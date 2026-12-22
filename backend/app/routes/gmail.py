from datetime import datetime, timezone
import html
from urllib.parse import urlencode
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..database import SessionLocal, get_db
from ..models import ContentItem, EmailContact, EmailSend, User
from ..schemas import (
    ContentItemResponse,
    EmailContactPayload,
    EmailContactResponse,
    EmailContactsImportRequest,
    EmailContactsImportResponse,
    EmailContactUpdateRequest,
    EmailSendRecordResponse,
    GmailAuthUrlResponse,
    GmailSendDueResponse,
    GmailStatusResponse,
    GmailTestSendRequest,
    SendEmailCampaignRequest,
)
from ..services.auth import get_current_user, require_approver
from ..services.gmail import (
    EmailCampaignError,
    GmailNotConfiguredError,
    GmailTokenExpiredError,
    build_auth_url,
    disconnect_gmail,
    exchange_code_and_save_connection,
    get_connection,
    get_valid_access_token,
    import_contacts_from_csv,
    is_connection_expired,
    is_gmail_oauth_configured,
    is_valid_email,
    normalize_email,
    normalize_tags,
    send_due_email_campaigns,
    send_email_campaign,
    send_test_email,
    verify_unsubscribe_token,
)
from ..services.serializers import content_to_response

router = APIRouter(tags=["gmail"])


def _contact_to_response(row: EmailContact) -> EmailContactResponse:
    return EmailContactResponse(
        contact_id=row.contact_id,
        email=row.email,
        name=row.name or "",
        company=row.company or "",
        tags=list(row.tags or []),
        subscribed=bool(row.subscribed),
        unsubscribedAt=row.unsubscribed_at.isoformat() if row.unsubscribed_at else None,
        createdAt=row.created_at.isoformat() if row.created_at else "",
    )


def _send_to_response(row: EmailSend) -> EmailSendRecordResponse:
    return EmailSendRecordResponse(
        send_id=row.send_id,
        content_id=row.content_id,
        contact_id=row.contact_id,
        recipientEmail=row.recipient_email,
        recipientName=row.recipient_name or "",
        status=row.status,
        providerMessageId=row.provider_message_id,
        error=row.error,
        sentAt=row.sent_at.isoformat() if row.sent_at else None,
    )


@router.get("/api/gmail/status", response_model=GmailStatusResponse)
def gmail_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    configured = is_gmail_oauth_configured()
    conn = get_connection(db)
    if not conn:
        return GmailStatusResponse(configured=configured, connected=False)

    needs_reconnect = False
    if is_connection_expired(conn):
        if conn.refresh_token and configured:
            try:
                get_valid_access_token(db, conn)
            except GmailTokenExpiredError:
                needs_reconnect = True
        else:
            needs_reconnect = True

    return GmailStatusResponse(
        configured=configured,
        connected=not needs_reconnect,
        accountEmail=conn.account_email or None,
        senderName=conn.sender_name or None,
        profilePicture=conn.profile_picture or None,
        needsReconnect=needs_reconnect,
    )


@router.get("/api/gmail/auth-url", response_model=GmailAuthUrlResponse)
def gmail_auth_url(
    redirect: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    try:
        url = build_auth_url(db, frontend_redirect=redirect)
        return GmailAuthUrlResponse(authUrl=url)
    except GmailNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/api/gmail/callback")
def gmail_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    fallback = f"{config.FRONTEND_APP_URL}/settings"
    if error:
        return RedirectResponse(f"{fallback}?{urlencode({'gmail_error': error})}")
    if not code or not state:
        return RedirectResponse(
            f"{fallback}?{urlencode({'gmail_error': 'missing_code_or_state'})}"
        )

    try:
        _, target_redirect = exchange_code_and_save_connection(db, code=code, state=state)
        separator = "&" if "?" in target_redirect else "?"
        return RedirectResponse(f"{target_redirect}{separator}gmail=connected")
    except Exception as exc:
        return RedirectResponse(
            f"{fallback}?{urlencode({'gmail_error': str(exc)})}"
        )


@router.post("/api/gmail/disconnect", response_model=GmailStatusResponse)
def gmail_disconnect(
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    disconnect_gmail(db)
    return GmailStatusResponse(configured=is_gmail_oauth_configured(), connected=False)


@router.post("/api/gmail/test-send")
def gmail_test_send(
    payload: GmailTestSendRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    try:
        message_id = send_test_email(
            db,
            to_email=payload.toEmail,
            subject=payload.subject,
            body=payload.body,
        )
        return {"ok": True, "messageId": message_id}
    except GmailTokenExpiredError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except EmailCampaignError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc)) from exc


@router.post("/api/gmail/send-due", response_model=GmailSendDueResponse)
def gmail_send_due(_: User = Depends(require_approver)):
    result = send_due_email_campaigns(SessionLocal)
    return GmailSendDueResponse(**result)


@router.get("/api/gmail/contacts", response_model=list[EmailContactResponse])
def list_email_contacts(
    tag: str | None = Query(default=None),
    search: str | None = Query(default=None),
    subscribed_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    stmt = select(EmailContact).order_by(EmailContact.created_at.desc())
    if subscribed_only:
        stmt = stmt.where(EmailContact.subscribed.is_(True))
    rows = db.execute(stmt).scalars().all()

    clean_tag = (tag or "").strip().lower()
    clean_search = (search or "").strip().lower()
    result: list[EmailContactResponse] = []
    for row in rows:
        if clean_tag and clean_tag not in {str(t).strip().lower() for t in (row.tags or [])}:
            continue
        if clean_search:
            hay = f"{row.email} {row.name} {row.company} {' '.join(row.tags or [])}".lower()
            if clean_search not in hay:
                continue
        result.append(_contact_to_response(row))
    return result


@router.post(
    "/api/gmail/contacts",
    response_model=EmailContactResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_email_contact(
    payload: EmailContactPayload,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    email = normalize_email(payload.email)
    if not is_valid_email(email):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a valid email address.",
        )

    existing = db.execute(
        select(EmailContact).where(EmailContact.email == email)
    ).scalar_one_or_none()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A contact with email '{email}' already exists.",
        )

    contact = EmailContact(
        contact_id=f"ctc-{uuid.uuid4().hex[:10]}",
        email=email,
        name=payload.name.strip(),
        company=payload.company.strip(),
        tags=normalize_tags(payload.tags),
        subscribed=bool(payload.subscribed),
        unsubscribed_at=None if payload.subscribed else datetime.now(timezone.utc),
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return _contact_to_response(contact)


@router.patch("/api/gmail/contacts/{contact_id}", response_model=EmailContactResponse)
def update_email_contact(
    contact_id: str,
    payload: EmailContactUpdateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    contact = db.get(EmailContact, contact_id)
    if not contact:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Contact '{contact_id}' was not found.",
        )

    if payload.name is not None:
        contact.name = payload.name.strip()
    if payload.company is not None:
        contact.company = payload.company.strip()
    if payload.tags is not None:
        contact.tags = normalize_tags(payload.tags)
    if payload.subscribed is not None:
        contact.subscribed = bool(payload.subscribed)
        contact.unsubscribed_at = None if contact.subscribed else datetime.now(timezone.utc)

    db.commit()
    db.refresh(contact)
    return _contact_to_response(contact)


@router.delete("/api/gmail/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_email_contact(
    contact_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    contact = db.get(EmailContact, contact_id)
    if not contact:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Contact '{contact_id}' was not found.",
        )
    db.delete(contact)
    db.commit()


@router.post("/api/gmail/contacts/import", response_model=EmailContactsImportResponse)
def import_email_contacts(
    payload: EmailContactsImportRequest,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    result = import_contacts_from_csv(
        db,
        csv_text=payload.csvText,
        default_tags=payload.defaultTags,
    )
    return EmailContactsImportResponse(**result)


@router.get("/api/gmail/unsubscribe", response_class=HTMLResponse)
def unsubscribe_email_contact(
    token: str = Query(..., min_length=4),
    db: Session = Depends(get_db),
):
    contact_id = verify_unsubscribe_token(token)
    if not contact_id:
        return HTMLResponse(
            status_code=400,
            content=(
                "<html><body style='font-family:sans-serif;padding:40px;text-align:center;'>"
                "<h2>Invalid unsubscribe link</h2>"
                "<p>This link is invalid or has expired.</p></body></html>"
            ),
        )

    contact = db.get(EmailContact, contact_id)
    if contact and contact.subscribed:
        contact.subscribed = False
        contact.unsubscribed_at = datetime.now(timezone.utc)
        db.commit()

    safe_email = html.escape(contact.email) if contact else "your email"
    return HTMLResponse(
        status_code=200,
        content=(
            "<html><body style='font-family:sans-serif;padding:40px;text-align:center;'>"
            "<h2>You've been unsubscribed</h2>"
            f"<p>{safe_email} will no longer receive marketing emails from us.</p></body></html>"
        ),
    )


@router.post("/api/content/{content_id}/send-email", response_model=ContentItemResponse)
def send_content_email(
    content_id: str,
    payload: SendEmailCampaignRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.platform != "Email":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only items with platform 'Email' can be sent via Gmail.",
        )
    if item.status not in ("Approved", "Scheduled", "Failed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only Approved, Scheduled, or Failed emails can be sent (current status: {item.status}).",
        )

    try:
        updated = send_email_campaign(
            db,
            item,
            actor=current_user.name or "Approver",
            subject_override=(payload.subject if payload else None),
            target_tags_override=(payload.targetTags if payload else None),
        )
        return content_to_response(updated)
    except GmailTokenExpiredError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except EmailCampaignError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/api/content/{content_id}/email-sends", response_model=list[EmailSendRecordResponse])
def list_content_email_sends(
    content_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    rows = db.execute(
        select(EmailSend)
        .where(EmailSend.content_id == content_id)
        .order_by(EmailSend.created_at.desc())
    ).scalars().all()
    return [_send_to_response(row) for row in rows]
