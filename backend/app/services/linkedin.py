from datetime import datetime, timedelta, timezone
import logging
import math
import secrets
import threading
from urllib.parse import urlencode
from zoneinfo import ZoneInfo
import httpx
from sqlalchemy.orm import Session

from .. import config
from ..models import ContentItem, LinkedInConnection, OAuthState
from .notifications import dispatch_notification, notify_linkedin_expiry_if_needed
from .image_generator import read_media_file

logger = logging.getLogger(__name__)

LINKEDIN_AUTH_URL = "https://www.linkedin.com/oauth/v2/authorization"
LINKEDIN_TOKEN_URL = "https://www.linkedin.com/oauth/v2/accessToken"
LINKEDIN_USERINFO_URL = "https://api.linkedin.com/v2/userinfo"
LINKEDIN_ME_URL = "https://api.linkedin.com/v2/me"
LINKEDIN_ASSETS_URL = "https://api.linkedin.com/v2/assets?action=registerUpload"
LINKEDIN_UGC_POSTS_URL = "https://api.linkedin.com/v2/ugcPosts"

LINKEDIN_SCOPES = "openid profile email w_member_social"
LINKEDIN_MAX_TEXT_LENGTH = 3000

_publish_lock = threading.Lock()


class LinkedInNotConfiguredError(RuntimeError):
    """Raised when LinkedIn OAuth client credentials are missing."""


class LinkedInNotConnectedError(RuntimeError):
    """Raised when no LinkedIn account is connected."""


class LinkedInTokenExpiredError(RuntimeError):
    """Raised when stored LinkedIn OAuth tokens are expired or revoked."""


class LinkedInPublishError(RuntimeError):
    """Raised when publishing a post to LinkedIn fails."""


def is_linkedin_oauth_configured() -> bool:
    return bool(config.LINKEDIN_CLIENT_ID and config.LINKEDIN_CLIENT_SECRET)


def normalize_timezone(tz_name: str | None) -> str:
    candidate = (tz_name or "").strip() or "UTC"
    try:
        ZoneInfo(candidate)
        return candidate
    except Exception:
        return "UTC"


def _display_date() -> str:
    return datetime.now().strftime("%b %-d, %Y")


def _display_datetime() -> str:
    return datetime.now().strftime("%b %-d, %Y at %-I:%M %p")


def get_connection(db: Session) -> LinkedInConnection | None:
    return db.get(LinkedInConnection, "default")


def is_connection_expired(conn: LinkedInConnection) -> bool:
    if not conn.access_token:
        return True
    if not conn.token_expires_at:
        return False
    expires_at = conn.token_expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at <= datetime.now(timezone.utc)


def get_token_expiry_details(conn: LinkedInConnection) -> tuple[int | None, bool]:
    """Returns (days_until_expiry, expiring_soon) for an active LinkedIn connection."""
    if not conn.token_expires_at:
        return None, False
    expires_at = conn.token_expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    remaining_seconds = (expires_at - datetime.now(timezone.utc)).total_seconds()
    if remaining_seconds <= 0:
        return 0, False
    days_until = max(1, math.ceil(remaining_seconds / 86400))
    expiring_soon = remaining_seconds <= config.LINKEDIN_EXPIRY_WARNING_DAYS * 86400
    return days_until, expiring_soon


def build_auth_url(db: Session, frontend_redirect: str | None = None) -> str:
    if not is_linkedin_oauth_configured():
        raise LinkedInNotConfiguredError(
            "LinkedIn OAuth is not configured on the backend. Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET to backend/.env."
        )

    state = secrets.token_urlsafe(24)
    redirect_target = (frontend_redirect or "").strip() or f"{config.FRONTEND_APP_URL}/settings"
    db.add(OAuthState(state=state, provider="linkedin", frontend_redirect=redirect_target))
    db.commit()

    params = {
        "response_type": "code",
        "client_id": config.LINKEDIN_CLIENT_ID,
        "redirect_uri": config.LINKEDIN_REDIRECT_URI,
        "state": state,
        "scope": LINKEDIN_SCOPES,
    }
    return f"{LINKEDIN_AUTH_URL}?{urlencode(params)}"


def _fetch_member_profile(client: httpx.Client, access_token: str) -> tuple[str, str, str, str]:
    headers = {"Authorization": f"Bearer {access_token}"}
    member_id = ""
    member_name = ""
    member_email = ""
    profile_picture = ""

    try:
        userinfo_resp = client.get(LINKEDIN_USERINFO_URL, headers=headers)
        if userinfo_resp.status_code == 200:
            info = userinfo_resp.json()
            member_id = str(info.get("sub") or "").strip()
            member_name = str(info.get("name") or "").strip()
            if not member_name:
                first = str(info.get("given_name") or "").strip()
                last = str(info.get("family_name") or "").strip()
                member_name = " ".join(part for part in (first, last) if part)
            member_email = str(info.get("email") or "").strip()
            profile_picture = str(info.get("picture") or "").strip()
    except Exception:
        pass

    if not member_id:
        me_resp = client.get(LINKEDIN_ME_URL, headers=headers)
        if me_resp.status_code == 200:
            me = me_resp.json()
            member_id = str(me.get("id") or "").strip()
            if not member_name:
                first = str(me.get("localizedFirstName") or "").strip()
                last = str(me.get("localizedLastName") or "").strip()
                member_name = " ".join(part for part in (first, last) if part)

    if not member_id:
        raise RuntimeError(
            "LinkedIn did not return a member ID. Ensure 'Sign In with LinkedIn using OpenID Connect' is enabled in your LinkedIn app."
        )

    return member_id, member_name or "LinkedIn Member", member_email, profile_picture


def exchange_code_and_save_connection(
    db: Session, *, code: str, state: str
) -> tuple[LinkedInConnection, str]:
    if not is_linkedin_oauth_configured():
        raise LinkedInNotConfiguredError("LinkedIn OAuth is not configured.")

    oauth_state = db.get(OAuthState, state)
    if not oauth_state or oauth_state.provider != "linkedin":
        raise ValueError("Invalid or expired OAuth state. Please try connecting again.")

    redirect_target = oauth_state.frontend_redirect or f"{config.FRONTEND_APP_URL}/settings"
    db.delete(oauth_state)
    db.commit()

    with httpx.Client(timeout=20.0) as client:
        token_resp = client.post(
            LINKEDIN_TOKEN_URL,
            data={
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": config.LINKEDIN_REDIRECT_URI,
                "client_id": config.LINKEDIN_CLIENT_ID,
                "client_secret": config.LINKEDIN_CLIENT_SECRET,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        token_resp.raise_for_status()
        token_data = token_resp.json()

        access_token = str(token_data.get("access_token") or "").strip()
        refresh_token = str(token_data.get("refresh_token") or "").strip()
        expires_in = int(token_data.get("expires_in", 5184000))
        scope = str(token_data.get("scope") or LINKEDIN_SCOPES)
        if not access_token:
            raise RuntimeError("LinkedIn did not return an access token.")

        member_id, member_name, member_email, profile_picture = _fetch_member_profile(
            client, access_token
        )

    expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(expires_in - 60, 60))
    existing = get_connection(db)
    if existing:
        existing.member_id = member_id
        existing.member_name = member_name
        existing.member_email = member_email or existing.member_email
        existing.profile_picture = profile_picture or existing.profile_picture
        existing.access_token = access_token
        if refresh_token:
            existing.refresh_token = refresh_token
        existing.token_expires_at = expires_at
        existing.scope = scope
        conn = existing
    else:
        conn = LinkedInConnection(
            id="default",
            member_id=member_id,
            member_name=member_name,
            member_email=member_email,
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


def get_valid_access_token(db: Session, conn: LinkedInConnection) -> str:
    if not is_connection_expired(conn):
        return conn.access_token

    if not conn.refresh_token or not is_linkedin_oauth_configured():
        raise LinkedInTokenExpiredError(
            "LinkedIn connection expired. Please reconnect your LinkedIn account."
        )

    with httpx.Client(timeout=20.0) as client:
        resp = client.post(
            LINKEDIN_TOKEN_URL,
            data={
                "grant_type": "refresh_token",
                "refresh_token": conn.refresh_token,
                "client_id": config.LINKEDIN_CLIENT_ID,
                "client_secret": config.LINKEDIN_CLIENT_SECRET,
            },
            headers={"Content-Type": "application/x-www-form-urlencoded"},
        )
        if resp.status_code in (400, 401):
            raise LinkedInTokenExpiredError(
                "LinkedIn access was revoked or expired. Please reconnect your account."
            )
        resp.raise_for_status()
        data = resp.json()

    new_token = str(data.get("access_token") or "").strip()
    if not new_token:
        raise LinkedInTokenExpiredError("Failed to refresh LinkedIn access token.")

    expires_in = int(data.get("expires_in", 5184000))
    conn.access_token = new_token
    if data.get("refresh_token"):
        conn.refresh_token = str(data["refresh_token"]).strip()
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(
        seconds=max(expires_in - 60, 60)
    )
    db.commit()
    return new_token


def disconnect_linkedin(db: Session) -> None:
    conn = get_connection(db)
    if not conn:
        return
    db.delete(conn)
    db.commit()


def _upload_linkedin_image(
    client: httpx.Client,
    *,
    token: str,
    member_id: str,
    image_bytes: bytes,
    mime_type: str,
) -> str:
    """Registers a LinkedIn image upload, uploads binary bytes, and returns the asset URN."""
    reg_payload = {
        "registerUploadRequest": {
            "recipes": ["urn:li:digitalmediaRecipe:feedshare-image"],
            "owner": f"urn:li:person:{member_id}",
            "serviceRelationships": [
                {
                    "relationshipType": "OWNER",
                    "identifier": "urn:li:userGeneratedContent",
                }
            ],
        }
    }
    reg_resp = client.post(
        LINKEDIN_ASSETS_URL,
        headers={
            "Authorization": f"Bearer {token}",
            "X-Restli-Protocol-Version": "2.0.0",
            "Content-Type": "application/json",
        },
        json=reg_payload,
    )
    if reg_resp.status_code == 401:
        raise LinkedInTokenExpiredError(
            "LinkedIn access expired or was revoked. Please reconnect your LinkedIn account."
        )
    if reg_resp.status_code >= 400:
        raise LinkedInPublishError(
            f"LinkedIn image upload registration failed (HTTP {reg_resp.status_code})."
        )

    reg_data = reg_resp.json().get("value") or {}
    asset_urn = str(reg_data.get("asset") or "").strip()
    upload_mech = (reg_data.get("uploadMechanism") or {}).get(
        "com.linkedin.digitalmedia.uploading.MediaUploadHttpRequest"
    ) or {}
    upload_url = str(upload_mech.get("uploadUrl") or "").strip()

    if not asset_urn or not upload_url:
        raise LinkedInPublishError("LinkedIn did not return an image upload URL.")

    put_resp = client.put(
        upload_url,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": mime_type or "image/png",
        },
        content=image_bytes,
    )
    if put_resp.status_code >= 400:
        raise LinkedInPublishError(
            f"LinkedIn image upload failed (HTTP {put_resp.status_code})."
        )
    return asset_urn


def publish_text_post_to_linkedin(
    db: Session, text: str, *, image_url: str | None = None
) -> tuple[str, str]:
    """Publishes a text (or text + image) post to the connected user's personal LinkedIn profile."""
    clean_text = (text or "").strip()
    if not clean_text:
        raise LinkedInPublishError("Post content is empty and cannot be published to LinkedIn.")
    if len(clean_text) > LINKEDIN_MAX_TEXT_LENGTH:
        raise LinkedInPublishError(
            f"LinkedIn posts cannot exceed {LINKEDIN_MAX_TEXT_LENGTH:,} characters "
            f"(current length: {len(clean_text):,}). Shorten the copy and retry."
        )

    conn = get_connection(db)
    if not conn:
        raise LinkedInNotConnectedError(
            "LinkedIn account is not connected. Connect LinkedIn in Settings or Calendar and retry."
        )

    token = get_valid_access_token(db, conn)
    if not conn.member_id:
        raise LinkedInNotConnectedError(
            "LinkedIn profile ID is missing. Please reconnect your LinkedIn account."
        )

    media_data = None
    if image_url:
        media_data = read_media_file(image_url)
        if not media_data:
            raise LinkedInPublishError(
                "Attached post image could not be found. Regenerate or remove the image and retry."
            )

    with httpx.Client(timeout=30.0) as client:
        share_content: dict = {
            "shareCommentary": {"text": clean_text},
            "shareMediaCategory": "NONE",
        }
        if media_data:
            image_bytes, mime_type = media_data
            asset_urn = _upload_linkedin_image(
                client,
                token=token,
                member_id=conn.member_id,
                image_bytes=image_bytes,
                mime_type=mime_type,
            )
            share_content["shareMediaCategory"] = "IMAGE"
            share_content["media"] = [
                {
                    "status": "READY",
                    "media": asset_urn,
                }
            ]

        payload = {
            "author": f"urn:li:person:{conn.member_id}",
            "lifecycleState": "PUBLISHED",
            "specificContent": {
                "com.linkedin.ugc.ShareContent": share_content,
            },
            "visibility": {"com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC"},
        }

        resp = client.post(
            LINKEDIN_UGC_POSTS_URL,
            headers={
                "Authorization": f"Bearer {token}",
                "X-Restli-Protocol-Version": "2.0.0",
                "Content-Type": "application/json",
            },
            json=payload,
        )

    if resp.status_code == 401:
        raise LinkedInTokenExpiredError(
            "LinkedIn access expired or was revoked. Please reconnect your LinkedIn account."
        )

    if resp.status_code >= 400:
        detail = ""
        try:
            err_json = resp.json()
            detail = err_json.get("message") or err_json.get("error_description") or ""
        except Exception:
            detail = (resp.text or "").strip()
        raise LinkedInPublishError(
            f"LinkedIn rejected the post (HTTP {resp.status_code})"
            + (f": {detail}" if detail else ".")
        )

    post_id = str(resp.headers.get("x-restli-id") or "").strip()
    if not post_id:
        try:
            post_id = str(resp.json().get("id") or "").strip()
        except Exception:
            post_id = ""

    post_url = f"https://www.linkedin.com/feed/update/{post_id}/" if post_id else ""
    return post_id, post_url


def is_scheduled_post_due(item: ContentItem, now_utc: datetime | None = None) -> bool:
    if not item.scheduled_at:
        return False
    try:
        local_naive = datetime.strptime(item.scheduled_at.strip()[:16], "%Y-%m-%dT%H:%M")
    except ValueError:
        return False

    tz = ZoneInfo(normalize_timezone(item.scheduled_timezone))
    scheduled_utc = local_naive.replace(tzinfo=tz).astimezone(timezone.utc)
    reference_utc = now_utc or datetime.now(timezone.utc)
    return scheduled_utc <= reference_utc


def publish_content_item_to_linkedin(
    db: Session,
    content_id: str,
    *,
    actor: str = "MarketFlow Auto-Publisher",
    require_due: bool = False,
) -> ContentItem:
    """
    Atomically claims a LinkedIn ContentItem and publishes it to the connected personal profile.
    Transitions status to Published on success or Failed (with publish_error) on failure.
    """
    allowed_statuses = ("Scheduled",) if require_due else ("Approved", "Scheduled", "Failed")
    claimed = (
        db.query(ContentItem)
        .filter(
            ContentItem.content_id == content_id,
            ContentItem.platform == "LinkedIn",
            ContentItem.status.in_(allowed_statuses),
            ContentItem.linkedin_post_id.is_(None),
        )
        .update({"status": "Publishing"}, synchronize_session=False)
    )
    db.commit()

    item = db.get(ContentItem, content_id)
    if not item:
        raise ValueError(f"Content item '{content_id}' was not found.")

    if claimed == 0:
        if item.platform != "LinkedIn":
            raise LinkedInPublishError("Only LinkedIn content items can be published to LinkedIn.")
        if item.linkedin_post_id or item.status == "Published":
            return item
        raise LinkedInPublishError(
            f"Content item cannot be published from status '{item.status}'."
        )

    import uuid

    now_display = _display_datetime()
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        post_id, post_url = publish_text_post_to_linkedin(
            db, item.text, image_url=item.image_url
        )
        item.status = "Published"
        item.linkedin_post_id = post_id or f"urn:li:share:published-{uuid.uuid4().hex[:8]}"
        item.linkedin_post_url = post_url or None
        item.published_at = now_iso
        item.publish_error = None
        item.date = _display_date()
        item.activity_history = [
            *(item.activity_history or []),
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "Published to LinkedIn",
                "note": post_url or "Published to personal LinkedIn profile",
                "createdAt": now_display,
                "timestamp": now_iso,
            },
        ]
        db.commit()
        db.refresh(item)
        dispatch_notification(
            db,
            "linkedin_published",
            headline=f"Published to LinkedIn: {item.title}",
            summary=f"{actor} published \"{item.title}\" to LinkedIn.",
            item=item,
            actor=actor,
            linkedin_post_url=item.linkedin_post_url,
        )
        return item
    except Exception as exc:
        logger.warning("LinkedIn publish failed for %s: %s", content_id, exc)
        item.status = "Failed"
        item.publish_error = str(exc)
        item.activity_history = [
            *(item.activity_history or []),
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "LinkedIn publish failed",
                "note": str(exc),
                "createdAt": now_display,
                "timestamp": now_iso,
            },
        ]
        db.commit()
        db.refresh(item)
        dispatch_notification(
            db,
            "linkedin_publish_failed",
            headline=f"LinkedIn publish failed: {item.title}",
            summary=f"Publishing \"{item.title}\" failed: {exc}",
            item=item,
            actor=actor,
            error=str(exc),
        )
        return item


def publish_due_linkedin_posts(
    session_factory, *, now_utc: datetime | None = None
) -> dict:
    """Checks for due Scheduled LinkedIn posts and publishes each one safely once."""
    published_count = 0
    failed_count = 0
    processed_ids: list[str] = []

    with _publish_lock:
        db = session_factory()
        try:
            candidates = (
                db.query(ContentItem)
                .filter(
                    ContentItem.status == "Scheduled",
                    ContentItem.platform == "LinkedIn",
                    ContentItem.scheduled_at.isnot(None),
                    ContentItem.linkedin_post_id.is_(None),
                )
                .all()
            )
            due_ids = [
                item.content_id
                for item in candidates
                if is_scheduled_post_due(item, now_utc=now_utc)
            ]
            conn = get_connection(db)
            if conn:
                needs_reconnect = is_connection_expired(conn) and not (
                    conn.refresh_token and is_linkedin_oauth_configured()
                )
                days_until, expiring_soon = (
                    (0, False) if needs_reconnect else get_token_expiry_details(conn)
                )
                notify_linkedin_expiry_if_needed(
                    db,
                    member_name=conn.member_name,
                    days_until=days_until,
                    expiring_soon=expiring_soon,
                    needs_reconnect=needs_reconnect,
                )
        finally:
            db.close()

        for cid in due_ids:
            pub_db = session_factory()
            try:
                updated = publish_content_item_to_linkedin(
                    pub_db,
                    cid,
                    actor="MarketFlow Auto-Publisher",
                    require_due=True,
                )
                processed_ids.append(cid)
                if updated.status == "Published":
                    published_count += 1
                elif updated.status == "Failed":
                    failed_count += 1
            except Exception as exc:
                logger.exception("Unexpected error publishing due LinkedIn post %s: %s", cid, exc)
            finally:
                pub_db.close()

    return {
        "publishedCount": published_count,
        "failedCount": failed_count,
        "processedIds": processed_ids,
    }
