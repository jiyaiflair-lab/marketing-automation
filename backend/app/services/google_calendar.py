from datetime import datetime, timedelta, timezone
import logging
import secrets
from urllib.parse import quote, urlencode
from zoneinfo import ZoneInfo
import httpx
from sqlalchemy.orm import Session

from .. import config
from ..models import ContentItem, GoogleCalendarConnection, OAuthState

logger = logging.getLogger(__name__)

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo"
GOOGLE_CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3"

GOOGLE_SCOPES = " ".join(
    [
        "https://www.googleapis.com/auth/calendar.events",
        "https://www.googleapis.com/auth/calendar.readonly",
        "https://www.googleapis.com/auth/userinfo.email",
    ]
)


class GoogleNotConfiguredError(RuntimeError):
    """Raised when Google OAuth client credentials are missing."""


class GoogleTokenRevokedError(RuntimeError):
    """Raised when stored Google OAuth tokens are revoked or expired beyond renewal."""


def is_google_oauth_configured() -> bool:
    return bool(config.GOOGLE_CLIENT_ID and config.GOOGLE_CLIENT_SECRET)


def _normalize_timezone(tz_name: str | None) -> str:
    candidate = (tz_name or "").strip() or "UTC"
    try:
        ZoneInfo(candidate)
        return candidate
    except Exception:
        return "UTC"


def get_connection(db: Session) -> GoogleCalendarConnection | None:
    return db.get(GoogleCalendarConnection, "default")


def build_auth_url(db: Session, frontend_redirect: str | None = None) -> str:
    if not is_google_oauth_configured():
        raise GoogleNotConfiguredError(
            "Google Calendar OAuth is not configured on the backend. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to backend/.env."
        )

    state = secrets.token_urlsafe(24)
    redirect_target = (frontend_redirect or "").strip() or f"{config.FRONTEND_APP_URL}/calendar"
    db.add(OAuthState(state=state, provider="google", frontend_redirect=redirect_target))
    db.commit()

    params = {
        "client_id": config.GOOGLE_CLIENT_ID,
        "redirect_uri": config.GOOGLE_REDIRECT_URI,
        "response_type": "code",
        "scope": GOOGLE_SCOPES,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
        "state": state,
    }
    return f"{GOOGLE_AUTH_URL}?{urlencode(params)}"


def exchange_code_and_save_connection(
    db: Session, *, code: str, state: str
) -> tuple[GoogleCalendarConnection, str]:
    if not is_google_oauth_configured():
        raise GoogleNotConfiguredError("Google Calendar OAuth is not configured.")

    oauth_state = db.get(OAuthState, state)
    if not oauth_state or (oauth_state.provider and oauth_state.provider != "google"):
        raise ValueError("Invalid or expired OAuth state. Please try connecting again.")

    redirect_target = oauth_state.frontend_redirect or f"{config.FRONTEND_APP_URL}/calendar"
    db.delete(oauth_state)
    db.commit()

    with httpx.Client(timeout=20.0) as client:
        token_resp = client.post(
            GOOGLE_TOKEN_URL,
            data={
                "code": code,
                "client_id": config.GOOGLE_CLIENT_ID,
                "client_secret": config.GOOGLE_CLIENT_SECRET,
                "redirect_uri": config.GOOGLE_REDIRECT_URI,
                "grant_type": "authorization_code",
            },
        )
        token_resp.raise_for_status()
        token_data = token_resp.json()

        access_token = token_data.get("access_token", "")
        refresh_token = token_data.get("refresh_token", "")
        expires_in = int(token_data.get("expires_in", 3600))
        if not access_token:
            raise RuntimeError("Google did not return an access token.")

        account_email = ""
        try:
            user_resp = client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if user_resp.status_code == 200:
                account_email = user_resp.json().get("email", "")
        except Exception:
            pass

        primary_name = "Primary Calendar"
        try:
            cal_resp = client.get(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/primary",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if cal_resp.status_code == 200:
                cal_json = cal_resp.json()
                primary_name = cal_json.get("summary") or primary_name
                if not account_email:
                    account_email = cal_json.get("id", "")
        except Exception:
            pass

    expires_at = datetime.now(timezone.utc) + timedelta(seconds=max(expires_in - 60, 60))
    existing = get_connection(db)
    if existing:
        existing.account_email = account_email or existing.account_email
        existing.access_token = access_token
        if refresh_token:
            existing.refresh_token = refresh_token
        existing.token_expires_at = expires_at
        if not existing.selected_calendar_id:
            existing.selected_calendar_id = "primary"
            existing.selected_calendar_name = primary_name
        conn = existing
    else:
        conn = GoogleCalendarConnection(
            id="default",
            account_email=account_email,
            access_token=access_token,
            refresh_token=refresh_token,
            token_expires_at=expires_at,
            selected_calendar_id="primary",
            selected_calendar_name=primary_name,
        )
        db.add(conn)

    db.commit()
    db.refresh(conn)

    try:
        sync_all_scheduled_posts_to_google(db)
    except Exception as exc:
        logger.warning("Initial scheduled-post backfill to Google Calendar skipped: %s", exc)

    return conn, redirect_target


def get_valid_access_token(db: Session, conn: GoogleCalendarConnection) -> str:
    now = datetime.now(timezone.utc)
    expires_at = conn.token_expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    if conn.access_token and expires_at and expires_at > now:
        return conn.access_token

    if not conn.refresh_token:
        raise GoogleTokenRevokedError(
            "Google Calendar session expired. Please reconnect your Google account."
        )

    with httpx.Client(timeout=20.0) as client:
        resp = client.post(
            GOOGLE_TOKEN_URL,
            data={
                "client_id": config.GOOGLE_CLIENT_ID,
                "client_secret": config.GOOGLE_CLIENT_SECRET,
                "refresh_token": conn.refresh_token,
                "grant_type": "refresh_token",
            },
        )
        if resp.status_code in (400, 401):
            raise GoogleTokenRevokedError(
                "Google Calendar access was revoked or expired. Please reconnect."
            )
        resp.raise_for_status()
        data = resp.json()

    new_token = data.get("access_token", "")
    if not new_token:
        raise GoogleTokenRevokedError("Failed to refresh Google Calendar token.")

    expires_in = int(data.get("expires_in", 3600))
    conn.access_token = new_token
    conn.token_expires_at = datetime.now(timezone.utc) + timedelta(
        seconds=max(expires_in - 60, 60)
    )
    db.commit()
    return new_token


def disconnect_google_calendar(db: Session) -> None:
    conn = get_connection(db)
    if not conn:
        return
    token_to_revoke = conn.refresh_token or conn.access_token
    if token_to_revoke:
        try:
            with httpx.Client(timeout=10.0) as client:
                client.post(
                    "https://oauth2.googleapis.com/revoke",
                    params={"token": token_to_revoke},
                )
        except Exception:
            pass
    db.delete(conn)
    db.commit()


def list_user_calendars(db: Session) -> list[dict]:
    conn = get_connection(db)
    if not conn:
        return []

    token = get_valid_access_token(db, conn)
    with httpx.Client(timeout=20.0) as client:
        resp = client.get(
            f"{GOOGLE_CALENDAR_API_BASE}/users/me/calendarList",
            headers={"Authorization": f"Bearer {token}"},
        )
        if resp.status_code == 401:
            raise GoogleTokenRevokedError("Google Calendar access expired. Please reconnect.")
        resp.raise_for_status()
        items = resp.json().get("items", [])

    return [
        {
            "id": cal["id"],
            "summary": cal.get("summary") or cal["id"],
            "primary": bool(cal.get("primary", False)),
            "timeZone": cal.get("timeZone"),
        }
        for cal in items
    ]


def list_events_in_range(
    db: Session, *, time_min: str, time_max: str
) -> list[dict]:
    conn = get_connection(db)
    if not conn:
        return []

    token = get_valid_access_token(db, conn)
    calendar_id = conn.selected_calendar_id or "primary"
    encoded_cal = quote(calendar_id, safe="")

    with httpx.Client(timeout=20.0) as client:
        resp = client.get(
            f"{GOOGLE_CALENDAR_API_BASE}/calendars/{encoded_cal}/events",
            headers={"Authorization": f"Bearer {token}"},
            params={
                "timeMin": time_min,
                "timeMax": time_max,
                "singleEvents": "true",
                "orderBy": "startTime",
                "maxResults": 250,
            },
        )
        if resp.status_code == 401:
            raise GoogleTokenRevokedError("Google Calendar access expired. Please reconnect.")
        resp.raise_for_status()
        raw_events = resp.json().get("items", [])

    events = []
    for ev in raw_events:
        if ev.get("status") == "cancelled":
            continue
        start_obj = ev.get("start") or {}
        end_obj = ev.get("end") or {}
        all_day = "date" in start_obj and "dateTime" not in start_obj
        start_val = start_obj.get("dateTime") or start_obj.get("date") or ""
        end_val = end_obj.get("dateTime") or end_obj.get("date") or start_val
        private_props = (ev.get("extendedProperties") or {}).get("private") or {}
        events.append(
            {
                "id": ev["id"],
                "title": ev.get("summary") or "(Untitled event)",
                "start": start_val,
                "end": end_val,
                "allDay": all_day,
                "htmlLink": ev.get("htmlLink"),
                "description": ev.get("description"),
                "location": ev.get("location"),
                "calendarId": calendar_id,
                "managedContentId": private_props.get("marketflowContentId"),
            }
        )
    return events


def _build_google_event_body(item: ContentItem, scheduled_at: str, time_zone: str) -> dict:
    # scheduled_at comes as "YYYY-MM-DDTHH:MM" local wall-clock time
    clean_dt = scheduled_at.strip()[:16]
    start_dt = datetime.strptime(clean_dt, "%Y-%m-%dT%H:%M")
    end_dt = start_dt + timedelta(minutes=30)
    tz = _normalize_timezone(time_zone)

    return {
        "summary": f"[{item.platform}] {item.title}",
        "description": (
            f"Campaign: {item.campaign_name}\n"
            f"Platform: {item.platform}\n"
            f"Status: Scheduled in MarketFlow AI\n\n"
            f"{item.text}"
        ),
        "start": {
            "dateTime": start_dt.strftime("%Y-%m-%dT%H:%M:%S"),
            "timeZone": tz,
        },
        "end": {
            "dateTime": end_dt.strftime("%Y-%m-%dT%H:%M:%S"),
            "timeZone": tz,
        },
        "extendedProperties": {
            "private": {
                "marketflowContentId": item.content_id,
            }
        },
    }


def sync_scheduled_event_to_google(
    db: Session, item: ContentItem, scheduled_at: str, time_zone: str = "UTC"
) -> tuple[str | None, str | None]:
    """Creates or updates a Google Calendar event if Google Calendar is connected."""
    conn = get_connection(db)
    if not conn:
        return None, None

    token = get_valid_access_token(db, conn)
    target_calendar = conn.selected_calendar_id or "primary"
    event_body = _build_google_event_body(item, scheduled_at, time_zone)

    with httpx.Client(timeout=20.0) as client:
        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
        }
        # Update existing event if on the same calendar
        if item.google_event_id and (
            not item.google_calendar_id or item.google_calendar_id == target_calendar
        ):
            encoded_cal = quote(target_calendar, safe="")
            encoded_ev = quote(item.google_event_id, safe="")
            patch_resp = client.patch(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/{encoded_cal}/events/{encoded_ev}",
                headers=headers,
                json=event_body,
            )
            if patch_resp.status_code in (200, 201):
                data = patch_resp.json()
                return data["id"], target_calendar
            if patch_resp.status_code not in (404, 410):
                patch_resp.raise_for_status()

        # If calendar changed, remove old event first
        if item.google_event_id and item.google_calendar_id and item.google_calendar_id != target_calendar:
            try:
                old_cal = quote(item.google_calendar_id, safe="")
                old_ev = quote(item.google_event_id, safe="")
                client.delete(
                    f"{GOOGLE_CALENDAR_API_BASE}/calendars/{old_cal}/events/{old_ev}",
                    headers={"Authorization": f"Bearer {token}"},
                )
            except Exception:
                pass

        encoded_cal = quote(target_calendar, safe="")
        create_resp = client.post(
            f"{GOOGLE_CALENDAR_API_BASE}/calendars/{encoded_cal}/events",
            headers=headers,
            json=event_body,
        )
        if create_resp.status_code == 401:
            raise GoogleTokenRevokedError("Google Calendar access expired. Please reconnect.")
        create_resp.raise_for_status()
        created = create_resp.json()
        return created["id"], target_calendar


def delete_google_event_for_content(db: Session, item: ContentItem) -> None:
    """Deletes the linked Google Calendar event if one exists and Google Calendar is connected."""
    if not item.google_event_id:
        return
    conn = get_connection(db)
    if not conn:
        return

    try:
        token = get_valid_access_token(db, conn)
        cal_id = item.google_calendar_id or conn.selected_calendar_id or "primary"
        encoded_cal = quote(cal_id, safe="")
        encoded_ev = quote(item.google_event_id, safe="")
        with httpx.Client(timeout=15.0) as client:
            resp = client.delete(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/{encoded_cal}/events/{encoded_ev}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if resp.status_code not in (200, 204, 404, 410):
                logger.warning("Unexpected status deleting Google event: %s", resp.status_code)
    except Exception as exc:
        logger.warning("Could not delete Google Calendar event %s: %s", item.google_event_id, exc)


def get_selected_calendar_timezone(db: Session, conn: GoogleCalendarConnection) -> str:
    """Fetches the selected Google Calendar's configured timeZone, falling back to UTC."""
    try:
        token = get_valid_access_token(db, conn)
        cal_id = quote(conn.selected_calendar_id or "primary", safe="")
        with httpx.Client(timeout=10.0) as client:
            resp = client.get(
                f"{GOOGLE_CALENDAR_API_BASE}/calendars/{cal_id}",
                headers={"Authorization": f"Bearer {token}"},
            )
            if resp.status_code == 200:
                return _normalize_timezone(resp.json().get("timeZone"))
    except Exception:
        pass
    return "UTC"


def sync_all_scheduled_posts_to_google(
    db: Session, time_zone: str | None = None
) -> int:
    """
    Pushes any Scheduled MarketFlow content items that are not yet linked to the active
    Google Calendar (e.g., posts scheduled before connecting or before switching calendars).
    """
    conn = get_connection(db)
    if not conn:
        return 0

    target_calendar = conn.selected_calendar_id or "primary"
    scheduled_items = (
        db.query(ContentItem)
        .filter(ContentItem.status == "Scheduled", ContentItem.scheduled_at.isnot(None))
        .all()
    )

    unsynced = [
        item
        for item in scheduled_items
        if not item.google_event_id or item.google_calendar_id != target_calendar
    ]
    if not unsynced:
        return 0

    resolved_tz = (
        _normalize_timezone(time_zone)
        if time_zone
        else get_selected_calendar_timezone(db, conn)
    )

    synced_count = 0
    for item in unsynced:
        event_id, cal_id = sync_scheduled_event_to_google(
            db, item, item.scheduled_at, resolved_tz
        )
        if event_id:
            item.google_event_id = event_id
            item.google_calendar_id = cal_id
            synced_count += 1

    if synced_count > 0:
        db.commit()

    return synced_count
