from urllib.parse import urlencode
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from .. import config
from ..database import get_db
from ..models import User
from ..schemas import (
    GoogleCalendarAuthUrlResponse,
    GoogleCalendarEventItem,
    GoogleCalendarListItem,
    GoogleCalendarSelectRequest,
    GoogleCalendarStatusResponse,
)
from ..services.auth import get_current_user, require_approver
from ..services.google_calendar import (
    GoogleNotConfiguredError,
    GoogleTokenRevokedError,
    build_auth_url,
    disconnect_google_calendar,
    exchange_code_and_save_connection,
    get_connection,
    get_valid_access_token,
    is_google_oauth_configured,
    list_events_in_range,
    list_user_calendars,
    sync_all_scheduled_posts_to_google,
)

router = APIRouter(prefix="/api/google-calendar", tags=["google-calendar"])


@router.get("/status", response_model=GoogleCalendarStatusResponse)
def google_calendar_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    configured = is_google_oauth_configured()
    conn = get_connection(db)
    if not conn:
        return GoogleCalendarStatusResponse(
            configured=configured,
            connected=False,
        )

    needs_reconnect = False
    if configured:
        try:
            get_valid_access_token(db, conn)
        except GoogleTokenRevokedError:
            needs_reconnect = True

    return GoogleCalendarStatusResponse(
        configured=configured,
        connected=not needs_reconnect,
        accountEmail=conn.account_email or None,
        selectedCalendarId=conn.selected_calendar_id or "primary",
        selectedCalendarName=conn.selected_calendar_name or "Primary Calendar",
        needsReconnect=needs_reconnect,
    )


@router.get("/auth-url", response_model=GoogleCalendarAuthUrlResponse)
def google_calendar_auth_url(
    redirect: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    try:
        url = build_auth_url(db, frontend_redirect=redirect)
        return GoogleCalendarAuthUrlResponse(authUrl=url)
    except GoogleNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/callback")
def google_calendar_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    fallback_redirect = f"{config.FRONTEND_APP_URL}/calendar"
    if error:
        return RedirectResponse(f"{fallback_redirect}?{urlencode({'gcal_error': error})}")
    if not code or not state:
        return RedirectResponse(
            f"{fallback_redirect}?{urlencode({'gcal_error': 'missing_code_or_state'})}"
        )

    try:
        _, target_redirect = exchange_code_and_save_connection(db, code=code, state=state)
        separator = "&" if "?" in target_redirect else "?"
        return RedirectResponse(f"{target_redirect}{separator}gcal=connected")
    except Exception as exc:
        return RedirectResponse(
            f"{fallback_redirect}?{urlencode({'gcal_error': str(exc)})}"
        )


@router.get("/calendars", response_model=list[GoogleCalendarListItem])
def get_google_calendars(
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    try:
        return list_user_calendars(db)
    except GoogleTokenRevokedError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


@router.post("/select-calendar", response_model=GoogleCalendarStatusResponse)
def select_google_calendar(
    payload: GoogleCalendarSelectRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    conn = get_connection(db)
    if not conn:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No Google Calendar account is connected.",
        )

    conn.selected_calendar_id = payload.calendarId
    conn.selected_calendar_name = payload.calendarName.strip() or payload.calendarId
    db.commit()
    db.refresh(conn)

    try:
        sync_all_scheduled_posts_to_google(db)
    except Exception:
        pass

    return GoogleCalendarStatusResponse(
        configured=is_google_oauth_configured(),
        connected=True,
        accountEmail=conn.account_email or None,
        selectedCalendarId=conn.selected_calendar_id,
        selectedCalendarName=conn.selected_calendar_name,
        needsReconnect=False,
    )


@router.post("/disconnect", response_model=GoogleCalendarStatusResponse)
def disconnect_calendar(
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    disconnect_google_calendar(db)
    return GoogleCalendarStatusResponse(
        configured=is_google_oauth_configured(),
        connected=False,
    )


@router.get("/events", response_model=list[GoogleCalendarEventItem])
def get_google_calendar_events(
    start: str = Query(..., description="ISO8601 range start"),
    end: str = Query(..., description="ISO8601 range end"),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    try:
        return list_events_in_range(db, time_min=start, time_max=end)
    except GoogleTokenRevokedError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc


@router.post("/sync-scheduled")
def sync_scheduled_posts_endpoint(
    timeZone: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    """Pushes any unsynced Scheduled MarketFlow posts into the connected Google Calendar."""
    try:
        count = sync_all_scheduled_posts_to_google(db, time_zone=timeZone)
        return {"syncedCount": count}
    except GoogleTokenRevokedError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
