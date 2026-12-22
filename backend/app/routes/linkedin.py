from urllib.parse import urlencode
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from .. import config
from ..database import SessionLocal, get_db
from ..models import User
from ..schemas import (
    LinkedInAuthUrlResponse,
    LinkedInPublishDueResponse,
    LinkedInStatusResponse,
)
from ..services.auth import get_current_user, require_approver
from ..services.linkedin import (
    LinkedInNotConfiguredError,
    LinkedInTokenExpiredError,
    build_auth_url,
    disconnect_linkedin,
    exchange_code_and_save_connection,
    get_connection,
    get_token_expiry_details,
    get_valid_access_token,
    is_connection_expired,
    is_linkedin_oauth_configured,
    publish_due_linkedin_posts,
)
from ..services.notifications import notify_linkedin_expiry_if_needed

router = APIRouter(prefix="/api/linkedin", tags=["linkedin"])


@router.get("/status", response_model=LinkedInStatusResponse)
def linkedin_status(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    configured = is_linkedin_oauth_configured()
    conn = get_connection(db)
    if not conn:
        return LinkedInStatusResponse(
            configured=configured,
            connected=False,
        )

    needs_reconnect = False
    if is_connection_expired(conn):
        if conn.refresh_token and configured:
            try:
                get_valid_access_token(db, conn)
            except LinkedInTokenExpiredError:
                needs_reconnect = True
        else:
            needs_reconnect = True

    days_until_expiry, expiring_soon = (
        (0, False) if needs_reconnect else get_token_expiry_details(conn)
    )
    notify_linkedin_expiry_if_needed(
        db,
        member_name=conn.member_name,
        days_until=days_until_expiry,
        expiring_soon=expiring_soon,
        needs_reconnect=needs_reconnect,
    )

    return LinkedInStatusResponse(
        configured=configured,
        connected=not needs_reconnect,
        memberName=conn.member_name or None,
        memberEmail=conn.member_email or None,
        profilePicture=conn.profile_picture or None,
        tokenExpiresAt=conn.token_expires_at.isoformat() if conn.token_expires_at else None,
        daysUntilExpiry=days_until_expiry,
        expiringSoon=expiring_soon and not needs_reconnect,
        needsReconnect=needs_reconnect,
    )


@router.get("/auth-url", response_model=LinkedInAuthUrlResponse)
def linkedin_auth_url(
    redirect: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    try:
        url = build_auth_url(db, frontend_redirect=redirect)
        return LinkedInAuthUrlResponse(authUrl=url)
    except LinkedInNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc


@router.get("/callback")
def linkedin_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    error_description: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    fallback_redirect = f"{config.FRONTEND_APP_URL}/settings"
    if error:
        message = error_description or error
        return RedirectResponse(
            f"{fallback_redirect}?{urlencode({'linkedin_error': message})}"
        )
    if not code or not state:
        return RedirectResponse(
            f"{fallback_redirect}?{urlencode({'linkedin_error': 'missing_code_or_state'})}"
        )

    try:
        _, target_redirect = exchange_code_and_save_connection(db, code=code, state=state)
        separator = "&" if "?" in target_redirect else "?"
        return RedirectResponse(f"{target_redirect}{separator}linkedin=connected")
    except Exception as exc:
        return RedirectResponse(
            f"{fallback_redirect}?{urlencode({'linkedin_error': str(exc)})}"
        )


@router.post("/disconnect", response_model=LinkedInStatusResponse)
def disconnect_linkedin_account(
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    disconnect_linkedin(db)
    return LinkedInStatusResponse(
        configured=is_linkedin_oauth_configured(),
        connected=False,
    )


@router.post("/publish-due", response_model=LinkedInPublishDueResponse)
def trigger_due_linkedin_publish(
    request: Request,
    _: User = Depends(require_approver),
):
    """Checks for any due Scheduled LinkedIn posts and publishes them immediately."""
    session_factory = getattr(request.app.state, "session_factory", SessionLocal)
    result = publish_due_linkedin_posts(session_factory)
    return LinkedInPublishDueResponse(**result)
