import base64
import csv
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from email.utils import formataddr
import hashlib
import hmac
import html
import io
import logging
import re
import secrets
import threading
import time
import uuid
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..models import ContentItem, EmailContact, EmailSend, GmailConnection, OAuthState
from .notifications import dispatch_notification

logger = logging.getLogger(__name__)
_send_lock = threading.Lock()

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send"

GMAIL_SCOPES = " ".join(
    [
        "https://www.googleapis.com/auth/gmail.send",
        "https://www.googleapis.com/auth/userinfo.email",
        "https://www.googleapis.com/auth/userinfo.profile",
    ]
)

EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class GmailNotConfiguredError(RuntimeError):
    """Raised when Google/Gmail OAuth client credentials are missing."""


class GmailTokenExpiredError(RuntimeError):
    """Raised when stored Gmail OAuth tokens are missing, revoked, or expired."""


class EmailCampaignError(RuntimeError):
    """Raised when an email campaign cannot be sent."""


def is_gmail_oauth_configured() -> bool:
    return bool(config.GMAIL_CLIENT_ID and config.GMAIL_CLIENT_SECRET)


def normalize_email(raw: str) -> str:
    return (raw or "").strip().lower()


def is_valid_email(raw: str) -> bool:
    return bool(EMAIL_REGEX.match(normalize_email(raw)))


def normalize_tags(raw: list[str] | str | None) -> list[str]:
    if isinstance(raw, str):
        items = re.split(r"[,;]+", raw)
    elif isinstance(raw, list):
        items = [str(item) for item in raw]
    else:
        return []
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in items:
        tag = item.strip()
        if not tag:
            continue
        key = tag.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(tag)
    return cleaned


def get_connection(db: Session) -> GmailConnection | None:
    return db.get(GmailConnection, "default")


def is_connection_expired(conn: GmailConnection) -> bool:
    if not conn.token_expires_at:
        return False
    expires_at = conn.token_expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at <= datetime.now(timezone.utc) + timedelta(seconds=60)


def build_auth_url(db: Session, frontend_redirect: str | None = None) -> str:
    if not is_gmail_oauth_configured():
        raise GmailNotConfiguredError(
            "Gmail OAuth is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET "
            "(or GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET) to backend/.env."
        )

    state = secrets.token_urlsafe(24)
    redirect_target = (frontend_redirect or "").strip() or f"{config.FRONTEND_APP_URL}/settings"
    db.add(OAuthState(state=state, provider="gmail", frontend_redirect=redirect_target))
    db.commit()

    params = {
        "client_id": config.GMAIL_CLIENT_ID,
        "redirect_uri": config.GMAIL_REDIRECT_URI,
        "response_type": "code",
        "scope": GMAIL_SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def exchange_code_and_save_connection(
    db: Session, *, code: str, state: str
) -> tuple[GmailConnection, str]:
    if not is_gmail_oauth_configured():
        raise GmailNotConfiguredError("Gmail OAuth is not configured.")

    oauth_state = db.get(OAuthState, state)
    if not oauth_state or oauth_state.provider != "gmail":
        raise ValueError("Invalid or expired OAuth state. Please try connecting Gmail again.")

    redirect_target = oauth_state.frontend_redirect or f"{config.FRONTEND_APP_URL}/settings"
    db.delete(oauth_state)
    db.commit()

    with httpx.Client(timeout=20.0) as client:
        token_resp = client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": config.GMAIL_CLIENT_ID,
                "client_secret": config.GMAIL_CLIENT_SECRET,
                "redirect_uri": config.GMAIL_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        token_resp.raise_for_status()
        token_data = token_resp.json()

        access_token = token_data.get("access_token", "")
        refresh_token = token_data.get("refresh_token", "")
        expires_in = int(token_data.get("expires_in", 3600))
        scope = token_data.get("scope", "")
        if not access_token:
            raise RuntimeError("Google did not return an access token.")

        account_email = ""
        sender_name = config.GMAIL_SENDER_NAME or ""
        profile_picture = ""
        try:
            user_resp = client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if user_resp.status_code == 200:
                info = user_resp.json()
                account_email = info.get("email", "")
                if not sender_name:
                    sender_name = info.get("name", "")
                profile_picture = info.get("picture", "")
        except Exception:
            pass

    expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(expires_in - 60, 60))
    existing = get_connection(db)
    if existing:
        existing.account_email = account_email or existing.account_email
        existing.sender_name = sender_name or existing.sender_name
        existing.profile_picture = profile_picture or existing.profile_picture
        existing.access_token = access_token
        if refresh_token:
            existing.refresh_token = refresh_token
        existing.token_expires_at = expires_at
        existing.scope = scope or existing.scope
        conn = existing
    else:
        conn = GmailConnection(
            id="default",
            account_email=account_email,
            sender_name=sender_name,
            profile_picture=profile_picture,
            access_token=access_token,
            refresh_token=refresh_token,
            token_expires_at=expires_at,
            scope=scope,
        )
        db.add(conn)

    db.commit()
    db.refresh(conn)
    return conn, redirect_target


def get_valid_access_token(db: Session, conn: GmailConnection | None = None) -> tuple[str, GmailConnection]:
    conn = conn or get_connection(db)
    if not conn or not conn.access_token:
        raise GmailTokenExpiredError(
            "Gmail is not connected. Connect a Gmail account in Settings."
        )

    if not is_connection_expired(conn):
        return conn.access_token, conn

    if not conn.refresh_token or not is_gmail_oauth_configured():
        raise GmailTokenExpiredError(
            "Your Gmail session expired. Please reconnect Gmail in Settings."
        )

    try:
        with httpx.Client(timeout=20.0) as client:
            resp = client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": config.GMAIL_CLIENT_ID,
                    "client_secret": config.GMAIL_CLIENT_SECRET,
                    "refresh_token": conn.refresh_token,
                    "grant_type": "refresh_token",
                },
            )
            if resp.status_code in (400, 401):
                raise GmailTokenExpiredError(
                    "Your Gmail permission was revoked or expired. Please reconnect in Settings."
                )
            resp.raise_for_status()
            data = resp.json()
    except GmailTokenExpiredError:
        raise
    except Exception as exc:
        raise GmailTokenExpiredError(f"Failed to refresh Gmail token: {exc}") from exc

    new_token = data.get("access_token", "")
    if not new_token:
        raise GmailTokenExpiredError("Google did not return a refreshed access token.")

    expires_in = int(data.get("expires_in", 3600))
    conn.access_token = new_token
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(expires_in - 60, 60))
    db.commit()
    db.refresh(conn)
    return conn.access_token, conn


def disconnect_gmail(db: Session) -> None:
    conn = get_connection(db)
    if conn:
        db.delete(conn)
        db.commit()


def make_unsubscribe_token(contact_id: str) -> str:
    secret = (config.AUTH_SECRET_KEY or "marketflow-dev-secret").encode("utf-8")
    sig = hmac.new(secret, contact_id.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    raw = f"{contact_id}.{sig}".encode("utf-8")
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def verify_unsubscribe_token(token: str) -> str | None:
    try:
        padded = token + "=" * (-len(token) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        contact_id, sig = decoded.rsplit(".", 1)
    except Exception:
        return None
    secret = (config.AUTH_SECRET_KEY or "marketflow-dev-secret").encode("utf-8")
    expected = hmac.new(secret, contact_id.encode("utf-8"), hashlib.sha256).hexdigest()[:32]
    if hmac.compare_digest(sig, expected):
        return contact_id
    return None


def build_unsubscribe_url(contact_id: str) -> str:
    token = make_unsubscribe_token(contact_id)
    base = config.BACKEND_PUBLIC_URL or "http://localhost:8000"
    return f"{base}/api/gmail/unsubscribe?{urlencode({'token': token})}"


def render_personalization(template: str, *, name: str = "", company: str = "") -> str:
    text = template or ""
    display_name = (name or "").strip() or "there"
    display_company = (company or "").strip() or "your team"
    text = re.sub(r"\{\{\s*name\s*\}\}", display_name, text, flags=re.IGNORECASE)
    text = re.sub(r"\{\{\s*company\s*\}\}", display_company, text, flags=re.IGNORECASE)
    return text


def extract_subject_and_body(item: ContentItem, override_subject: str | None = None) -> tuple[str, str]:
    raw_body = (item.text or "").strip()
    subject = (override_subject or item.email_subject or "").strip()

    if not subject:
        match = re.match(r"^\s*subject\s*:\s*(.+?)\s*(?:\r?\n|$)", raw_body, flags=re.IGNORECASE)
        if match:
            subject = match.group(1).strip()
            raw_body = raw_body[match.end():].lstrip()
        else:
            subject = (item.title or item.campaign_name or "Update from MarketFlow AI").strip()

    return subject, raw_body


def _build_html_body(body_text: str, *, image_url: str | None = None, unsubscribe_url: str | None = None) -> str:
    escaped_paragraphs = [
        f"<p style=\"margin:0 0 12px 0;line-height:1.55;\">{html.escape(p).replace(chr(10), '<br>')}</p>"
        for p in re.split(r"\n{2,}", body_text.strip())
        if p.strip()
    ]
    img_block = ""
    if image_url and image_url.startswith(("http://", "https://")):
        img_block = (
            f'<div style="margin:0 0 16px 0;">'
            f'<img src="{html.escape(image_url)}" alt="" style="max-width:100%;height:auto;border-radius:8px;display:block;">'
            f"</div>"
        )
    unsub_block = ""
    if unsubscribe_url:
        unsub_block = (
            f'<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 12px 0;">'
            f'<p style="margin:0;font-size:12px;color:#64748b;">'
            f'Don\'t want to receive these emails? '
            f'<a href="{html.escape(unsubscribe_url)}" style="color:#4f46e5;">Unsubscribe</a>.'
            f"</p>"
        )
    return (
        '<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;'
        'font-size:14px;color:#0f172a;max-width:600px;margin:0 auto;padding:16px;">'
        f"{img_block}{''.join(escaped_paragraphs)}{unsub_block}"
        "</body></html>"
    )


def build_raw_mime_message(
    *,
    sender_email: str,
    sender_name: str,
    to_email: str,
    subject: str,
    body_text: str,
    image_url: str | None = None,
    unsubscribe_url: str | None = None,
) -> str:
    msg = EmailMessage()
    msg["From"] = formataddr((sender_name, sender_email)) if sender_name else sender_email
    msg["To"] = to_email
    msg["Subject"] = subject
    if unsubscribe_url:
        msg["List-Unsubscribe"] = f"<{unsubscribe_url}>"

    plain_full = body_text.strip()
    if unsubscribe_url:
        plain_full = f"{plain_full}\n\n---\nUnsubscribe: {unsubscribe_url}"
    msg.set_content(plain_full)

    html_content = _build_html_body(
        body_text,
        image_url=image_url,
        unsubscribe_url=unsubscribe_url,
    )
    msg.add_alternative(html_content, subtype="html")
    return base64.urlsafe_b64encode(msg.as_bytes()).decode("ascii")


def _send_raw_via_gmail(client: httpx.Client, access_token: str, raw_b64: str) -> str:
    resp = client.post(
        GMAIL_SEND_URL,
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
        json={"raw": raw_b64},
    )
    if resp.status_code == 401:
        raise GmailTokenExpiredError("Gmail access token expired or revoked.")
    if resp.status_code >= 400:
        detail = resp.text[:300]
        try:
            err = resp.json().get("error", {})
            detail = err.get("message") or detail
        except Exception:
            pass
        raise RuntimeError(f"Gmail API error ({resp.status_code}): {detail}")
    return resp.json().get("id", "")


def send_test_email(
    db: Session,
    *,
    to_email: str,
    subject: str,
    body: str,
) -> str:
    if not is_valid_email(to_email):
        raise EmailCampaignError("Please enter a valid recipient email address.")
    access_token, conn = get_valid_access_token(db)
    sender_email = conn.account_email
    if not sender_email:
        raise EmailCampaignError("Connected Gmail account does not have an email address.")

    rendered_subject = render_personalization(subject, name="there", company="MarketFlow AI")
    rendered_body = render_personalization(body, name="there", company="MarketFlow AI")
    raw_b64 = build_raw_mime_message(
        sender_email=sender_email,
        sender_name=conn.sender_name or config.GMAIL_SENDER_NAME or "",
        to_email=normalize_email(to_email),
        subject=rendered_subject,
        body_text=rendered_body,
    )
    with httpx.Client(timeout=20.0) as client:
        return _send_raw_via_gmail(client, access_token, raw_b64)


def resolve_target_contacts(db: Session, target_tags: list[str] | None) -> list[EmailContact]:
    contacts = db.execute(
        select(EmailContact)
        .where(EmailContact.subscribed.is_(True))
        .order_by(EmailContact.created_at.asc())
    ).scalars().all()
    clean_targets = {t.lower() for t in normalize_tags(target_tags)}
    if not clean_targets:
        return list(contacts)
    matched: list[EmailContact] = []
    for contact in contacts:
        contact_tags = {str(t).strip().lower() for t in (contact.tags or [])}
        if contact_tags & clean_targets:
            matched.append(contact)
    return matched


def _display_datetime() -> str:
    return datetime.now(timezone.utc).strftime("%b %d, %Y %H:%M UTC")


def _parse_scheduled_utc(item: ContentItem) -> datetime | None:
    raw = (item.scheduled_at or "").strip()
    if not raw:
        return None
    tz_name = (item.scheduled_timezone or "UTC").strip() or "UTC"
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = timezone.utc
    for fmt in ("%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            dt = datetime.strptime(raw[:19], fmt)
            return dt.replace(tzinfo=tz).astimezone(timezone.utc)
        except ValueError:
            continue
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=tz)
        return parsed.astimezone(timezone.utc)
    except ValueError:
        return None


def send_email_campaign(
    db: Session,
    item: ContentItem,
    *,
    actor: str = "Approver",
    subject_override: str | None = None,
    target_tags_override: list[str] | None = None,
) -> ContentItem:
    if item.platform != "Email":
        raise EmailCampaignError(f"Content item '{item.content_id}' is not an Email item.")

    if target_tags_override is not None:
        item.email_target_tags = normalize_tags(target_tags_override)
    if subject_override is not None:
        item.email_subject = subject_override.strip() or item.email_subject

    subject, body_template = extract_subject_and_body(item, subject_override)
    item.email_subject = subject
    if not body_template.strip():
        raise EmailCampaignError("Email body is empty.")

    recipients = resolve_target_contacts(db, item.email_target_tags)
    if not recipients:
        raise EmailCampaignError(
            "No subscribed contacts match this email's target tags. Add or import contacts first."
        )

    access_token, conn = get_valid_access_token(db)
    sender_email = conn.account_email
    sender_name = conn.sender_name or config.GMAIL_SENDER_NAME or ""
    if not sender_email:
        raise EmailCampaignError("Connected Gmail account is missing a sender email address.")

    existing_sends = {
        row.contact_id: row
        for row in db.execute(
            select(EmailSend).where(EmailSend.content_id == item.content_id)
        ).scalars().all()
    }

    sent_now = 0
    failed_now = 0
    errors: list[str] = []

    image_url = item.image_url
    if image_url and image_url.startswith("/"):
        image_url = f"{config.BACKEND_PUBLIC_URL}{image_url}"

    with httpx.Client(timeout=20.0) as client:
        for idx, contact in enumerate(recipients):
            send_row = existing_sends.get(contact.contact_id)
            if send_row and send_row.status == "sent":
                continue

            if not send_row:
                send_row = EmailSend(
                    send_id=f"ems-{uuid.uuid4().hex[:10]}",
                    content_id=item.content_id,
                    contact_id=contact.contact_id,
                    recipient_email=contact.email,
                    recipient_name=contact.name or "",
                    status="queued",
                )
                db.add(send_row)

            rendered_subject = render_personalization(
                subject, name=contact.name, company=contact.company
            )
            rendered_body = render_personalization(
                body_template, name=contact.name, company=contact.company
            )
            unsub_url = build_unsubscribe_url(contact.contact_id)
            raw_b64 = build_raw_mime_message(
                sender_email=sender_email,
                sender_name=sender_name,
                to_email=contact.email,
                subject=rendered_subject,
                body_text=rendered_body,
                image_url=image_url,
                unsubscribe_url=unsub_url,
            )

            try:
                msg_id = _send_raw_via_gmail(client, access_token, raw_b64)
                send_row.status = "sent"
                send_row.provider_message_id = msg_id
                send_row.error = None
                send_row.sent_at = datetime.now(timezone.utc)
                sent_now += 1
            except GmailTokenExpiredError as exc:
                send_row.status = "failed"
                send_row.error = str(exc)
                failed_now += 1
                errors.append(str(exc))
                db.commit()
                break
            except Exception as exc:
                send_row.status = "failed"
                send_row.error = str(exc)[:500]
                failed_now += 1
                errors.append(f"{contact.email}: {exc}")

            db.commit()
            if config.GMAIL_SEND_DELAY_SECONDS > 0 and idx < len(recipients) - 1:
                time.sleep(config.GMAIL_SEND_DELAY_SECONDS)

    all_rows = db.execute(
        select(EmailSend).where(EmailSend.content_id == item.content_id)
    ).scalars().all()
    total_sent = sum(1 for row in all_rows if row.status == "sent")
    total_failed = sum(1 for row in all_rows if row.status == "failed")

    item.email_sent_count = total_sent
    item.email_failed_count = total_failed
    now_iso = datetime.now(timezone.utc).isoformat()

    if total_sent > 0 and failed_now == 0:
        item.status = "Published"
        item.published_at = now_iso
        item.publish_error = None
        action_label = f"Sent email to {total_sent} recipient{'s' if total_sent != 1 else ''}"
    elif total_sent > 0:
        item.status = "Published"
        item.published_at = now_iso
        item.publish_error = f"{failed_now} failed: {errors[0][:250]}" if errors else f"{failed_now} failed"
        action_label = f"Sent email ({total_sent} sent, {total_failed} failed)"
    else:
        item.status = "Failed"
        item.publish_error = errors[0][:500] if errors else "No emails could be delivered."
        action_label = "Email send failed"

    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": actor,
            "action": action_label,
            "note": f"Subject: {subject} · From: {sender_email}",
            "createdAt": _display_datetime(),
            "timestamp": now_iso,
        },
    ]
    db.commit()
    db.refresh(item)

    if total_sent > 0:
        dispatch_notification(
            db,
            "email_sent",
            headline=f"Email sent: {item.title}",
            summary=(
                f"Delivered to {total_sent} recipient{'s' if total_sent != 1 else ''}"
                + (f" ({total_failed} failed)." if total_failed else ".")
            ),
            item=item,
            actor=actor,
            error=item.publish_error or "",
        )
    else:
        dispatch_notification(
            db,
            "email_send_failed",
            headline=f"Email send failed: {item.title}",
            summary=f"Could not deliver \"{item.title}\" via Gmail.",
            item=item,
            actor=actor,
            error=item.publish_error or "Unknown Gmail error",
        )

    return item


def send_due_email_campaigns(session_factory) -> dict:
    now = datetime.now(timezone.utc)
    published_count = 0
    failed_count = 0
    processed_ids: list[str] = []

    with _send_lock:
        with session_factory() as db:
            candidates = db.execute(
                select(ContentItem).where(
                    ContentItem.platform == "Email",
                    ContentItem.status == "Scheduled",
                )
            ).scalars().all()

            due_ids: list[str] = []
            for item in candidates:
                due_at = _parse_scheduled_utc(item)
                if not due_at or due_at > now:
                    continue
                claimed = (
                    db.query(ContentItem)
                    .filter(
                        ContentItem.content_id == item.content_id,
                        ContentItem.platform == "Email",
                        ContentItem.status == "Scheduled",
                    )
                    .update({"status": "Publishing"}, synchronize_session=False)
                )
                db.commit()
                if claimed == 1:
                    due_ids.append(item.content_id)

        for content_id in due_ids:
            with session_factory() as db:
                item = db.get(ContentItem, content_id)
                if not item:
                    continue
                processed_ids.append(content_id)
                try:
                    updated = send_email_campaign(db, item, actor="MarketFlow Scheduler")
                    if updated.status == "Published":
                        published_count += 1
                    else:
                        failed_count += 1
                except Exception as exc:
                    logger.warning("Scheduled email '%s' failed: %s", content_id, exc)
                    item.status = "Failed"
                    item.publish_error = str(exc)[:500]
                    db.commit()
                    failed_count += 1
                    dispatch_notification(
                        db,
                        "email_send_failed",
                        headline=f"Scheduled email failed: {item.title}",
                        summary=f"Scheduled Gmail send for \"{item.title}\" failed.",
                        item=item,
                        actor="MarketFlow Scheduler",
                        error=str(exc),
                    )

    return {
        "publishedCount": published_count,
        "failedCount": failed_count,
        "processedIds": processed_ids,
    }


def import_contacts_from_csv(
    db: Session,
    *,
    csv_text: str,
    default_tags: list[str] | None = None,
) -> dict:
    defaults = normalize_tags(default_tags)
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    if not reader.fieldnames:
        return {"added": 0, "updated": 0, "skipped": 0, "errors": ["CSV appears to be empty or missing a header row."]}

    header_map = {name.strip().lower(): name for name in reader.fieldnames if name}
    email_col = (
        header_map.get("email")
        or header_map.get("email address")
        or header_map.get("e-mail")
    )
    if not email_col:
        return {
            "added": 0,
            "updated": 0,
            "skipped": 0,
            "errors": ["CSV must include an 'email' column header."],
        }

    name_col = header_map.get("name") or header_map.get("full name") or header_map.get("first name")
    company_col = header_map.get("company") or header_map.get("organization")
    tags_col = header_map.get("tags") or header_map.get("list") or header_map.get("segment")

    added = 0
    updated = 0
    skipped = 0
    errors: list[str] = []

    for row_num, row in enumerate(reader, start=2):
        raw_email = (row.get(email_col) or "").strip()
        email = normalize_email(raw_email)
        if not email:
            skipped += 1
            continue
        if not is_valid_email(email):
            skipped += 1
            errors.append(f"Row {row_num}: invalid email '{raw_email}'")
            continue

        name = (row.get(name_col) or "").strip() if name_col else ""
        company = (row.get(company_col) or "").strip() if company_col else ""
        row_tags = normalize_tags(row.get(tags_col) if tags_col else None)
        merged_tags = normalize_tags([*defaults, *row_tags])

        existing = db.execute(
            select(EmailContact).where(EmailContact.email == email)
        ).scalar_one_or_none()

        if existing:
            if name:
                existing.name = name
            if company:
                existing.company = company
            if merged_tags:
                existing.tags = normalize_tags([*(existing.tags or []), *merged_tags])
            updated += 1
        else:
            db.add(
                EmailContact(
                    contact_id=f"ctc-{uuid.uuid4().hex[:10]}",
                    email=email,
                    name=name,
                    company=company,
                    tags=merged_tags,
                    subscribed=True,
                )
            )
            added += 1

    db.commit()
    return {"added": added, "updated": updated, "skipped": skipped, "errors": errors[:20]}
