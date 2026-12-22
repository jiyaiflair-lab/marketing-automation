from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..schemas import NotificationSettingsResponse, NotificationSettingsUpdateRequest
from ..services.auth import get_current_user, require_approver
from ..services.notifications import (
    get_or_create_notification_settings,
    is_n8n_webhook_configured,
    normalized_event_preferences,
)

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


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
