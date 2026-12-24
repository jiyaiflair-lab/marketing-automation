from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import (
    InAppNotificationListResponse,
    NotificationSettingsResponse,
    NotificationSettingsUpdateRequest,
)
from ..services.auth import get_current_user, require_approver
from ..services.notifications import (
    get_or_create_notification_settings,
    is_n8n_webhook_configured,
    list_in_app_notifications,
    mark_all_in_app_notifications_read,
    mark_in_app_notification_read,
    normalized_event_preferences,
)

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=InAppNotificationListResponse)
def get_in_app_notifications(
    limit: int = Query(default=25, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    data = list_in_app_notifications(db, current_user, limit=limit)
    return InAppNotificationListResponse(**data)


@router.post("/{notification_id}/read")
def read_single_notification(
    notification_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    found = mark_in_app_notification_read(db, notification_id, current_user.user_id)
    if not found:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )
    return {"ok": True}


@router.post("/read-all")
def read_all_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    updated = mark_all_in_app_notifications_read(db, current_user)
    return {"ok": True, "updated": updated}


def _to_settings_response(row) -> NotificationSettingsResponse:
    return NotificationSettingsResponse(
        configured=is_n8n_webhook_configured(),
        enabled=bool(row.enabled),
        events=normalized_event_preferences(row.events),
        updatedAt=row.updated_at.isoformat() if row.updated_at else None,
    )


@router.get("/settings", response_model=NotificationSettingsResponse)
def get_notification_settings(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    row = get_or_create_notification_settings(db)
    return _to_settings_response(row)


@router.put("/settings", response_model=NotificationSettingsResponse)
def update_notification_settings(
    payload: NotificationSettingsUpdateRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    row = get_or_create_notification_settings(db)
    row.enabled = bool(payload.enabled)
    row.events = normalized_event_preferences(payload.events)
    db.commit()
    db.refresh(row)
    return _to_settings_response(row)
