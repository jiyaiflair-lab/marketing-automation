from datetime import datetime, timezone
import logging
import threading
from typing import Any
from urllib.parse import urlparse
import uuid

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import config
from ..models import ContentItem, InAppNotification, NotificationSettings, User

logger = logging.getLogger(__name__)

DEFAULT_EVENT_PREFERENCES: dict[str, bool] = {
    "draftsGenerated": True,
    "submitted": True,
    "approved": True,
    "rejected": True,
    "changesRequested": True,
    "scheduled": True,
    "published": True,
    "failed": True,
    "linkedinExpiry": True,
}

EVENT_METADATA: dict[str, dict[str, str]] = {
    "drafts_generated": {
        "targetAudience": "team",
        "preferenceKey": "draftsGenerated",
        "severity": "info",
    },
    "submitted_for_approval": {
        "targetAudience": "approvers",
        "preferenceKey": "submitted",
        "severity": "info",
    },
    "content_approved": {
        "targetAudience": "team",
        "preferenceKey": "approved",
        "severity": "success",
    },
    "content_rejected": {
        "targetAudience": "team",
        "preferenceKey": "rejected",
        "severity": "warning",
    },
    "changes_requested": {
        "targetAudience": "team",
        "preferenceKey": "changesRequested",
        "severity": "warning",
    },
    "content_scheduled": {
        "targetAudience": "team",
        "preferenceKey": "scheduled",
        "severity": "info",
    },
    "linkedin_published": {
        "targetAudience": "team",
        "preferenceKey": "published",
        "severity": "success",
    },
    "linkedin_publish_failed": {
        "targetAudience": "team",
        "preferenceKey": "failed",
        "severity": "error",
    },
    "email_sent": {
        "targetAudience": "team",
        "preferenceKey": "published",
        "severity": "success",
    },
    "email_send_failed": {
        "targetAudience": "team",
        "preferenceKey": "failed",
        "severity": "error",
    },
    "manual_publish_due": {
        "targetAudience": "team",
        "preferenceKey": "scheduled",
        "severity": "warning",
    },
    "content_published": {
        "targetAudience": "team",
        "preferenceKey": "published",
        "severity": "success",
    },
    "linkedin_token_expiring": {
        "targetAudience": "approvers",
        "preferenceKey": "linkedinExpiry",
        "severity": "warning",
    },
    "linkedin_token_expired": {
        "targetAudience": "approvers",
        "preferenceKey": "linkedinExpiry",
        "severity": "error",
    },
}


class WebhookValidationError(ValueError):
    """Raised when an n8n webhook URL is missing or invalid."""


def validate_webhook_url(raw_url: str) -> str:
    cleaned = (raw_url or "").strip()
    if not cleaned:
        raise WebhookValidationError(
            "Add N8N_WEBHOOK_URL to backend/.env and restart the backend to enable n8n notifications."
        )
    parsed = urlparse(cleaned)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise WebhookValidationError(
            "N8N_WEBHOOK_URL in backend/.env must start with http:// or https:// and include a valid host."
        )
    return cleaned


def get_env_webhook_config() -> tuple[str, str]:
    return (config.N8N_WEBHOOK_URL or "").strip(), (config.N8N_WEBHOOK_SECRET or "").strip()


def is_n8n_webhook_configured() -> bool:
    url, _ = get_env_webhook_config()
    if not url:
        return False
    parsed = urlparse(url)
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def normalized_event_preferences(raw_events: dict | None) -> dict[str, bool]:
    merged = dict(DEFAULT_EVENT_PREFERENCES)
    if isinstance(raw_events, dict):
        for key in DEFAULT_EVENT_PREFERENCES:
            if key in raw_events:
                merged[key] = bool(raw_events[key])
    return merged


def get_or_create_notification_settings(db: Session) -> NotificationSettings:
    row = db.get(NotificationSettings, "default")
    if row:
        return row
    row = NotificationSettings(
        id="default",
        enabled=True,
        webhook_url="",
        webhook_secret="",
        events=dict(DEFAULT_EVENT_PREFERENCES),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _build_action_url(event_name: str, *, campaign_id: str | None = None, content_id: str | None = None) -> str:
    base = config.FRONTEND_APP_URL or "http://localhost:5173"
    if event_name == "submitted_for_approval":
        return f"{base}/approvals?contentId={content_id}" if content_id else f"{base}/approvals"
    if event_name in ("drafts_generated", "changes_requested", "content_rejected"):
        if campaign_id and content_id:
            return f"{base}/create?campaignId={campaign_id}&contentId={content_id}"
        if campaign_id:
            return f"{base}/create?campaignId={campaign_id}"
        return f"{base}/create"
    if event_name in ("linkedin_token_expiring", "linkedin_token_expired"):
        return f"{base}/settings#settings-integrations"
    if event_name == "manual_publish_due" and content_id:
        return f"{base}/library?contentId={content_id}"
    return f"{base}/library"


_SEVERITY_PREFIX = {
    "error": ":rotating_light:",
    "warning": ":warning:",
    "success": ":white_check_mark:",
    "info": ":mega:",
}


def format_slack_message(
    *,
    event_name: str,
    target_audience: str,
    severity: str,
    headline: str,
    summary: str,
    campaign_name: str | None = None,
    content_title: str | None = None,
    platform: str | None = None,
    status: str | None = None,
    actor: str | None = None,
    assigned_approver_name: str | None = None,
    comment: str | None = None,
    error: str | None = None,
    scheduled_at: str | None = None,
    scheduled_timezone: str | None = None,
    linkedin_post_url: str | None = None,
    action_url: str | None = None,
) -> str:
    """Formats a ready-to-post Slack mrkdwn message body for n8n Slack nodes."""
    badge = ":bell:" if event_name == "submitted_for_approval" else _SEVERITY_PREFIX.get(severity, ":mega:")
    if target_audience == "approvers" and severity == "info":
        badge = ":bell:"

    lines: list[str] = [f"{badge} *{headline}*", summary]

    meta_parts: list[str] = []
    if campaign_name:
        meta_parts.append(f"*Campaign:* {campaign_name}")
    if platform:
        meta_parts.append(f"*Platform:* {platform}")
    if status:
        meta_parts.append(f"*Status:* {status}")
    if meta_parts:
        lines.append("  |  ".join(meta_parts))

    if content_title:
        lines.append(f"*Post:* {content_title}")

    people_parts: list[str] = []
    if actor:
        people_parts.append(f"*By:* {actor}")
    if assigned_approver_name:
        people_parts.append(f"*Assigned Approver:* {assigned_approver_name}")
    if people_parts:
        lines.append("  |  ".join(people_parts))

    if scheduled_at:
        tz_suffix = f" ({scheduled_timezone})" if scheduled_timezone else ""
        lines.append(f"*Scheduled:* {scheduled_at}{tz_suffix}")

    clean_comment = (comment or "").strip()
    if clean_comment:
        lines.append(f"*Feedback:* {clean_comment}")

    clean_error = (error or "").strip()
    if clean_error:
        lines.append(f"*Error:* {clean_error}")

    link_parts: list[str] = []
    if linkedin_post_url:
        link_parts.append(f"<{linkedin_post_url}|View Live on LinkedIn>")
    if action_url:
        link_parts.append(f"<{action_url}|Open in MarketFlow AI>")
    if link_parts:
        lines.append("  •  ".join(link_parts))

    return "\n".join(line for line in lines if line)


def build_notification_payload(
    *,
    event_name: str,
    target_audience: str,
    severity: str,
    headline: str,
    summary: str,
    campaign_id: str | None = None,
    campaign_name: str | None = None,
    content_id: str | None = None,
    content_title: str | None = None,
    platform: str | None = None,
    status: str | None = None,
    actor: str | None = None,
    assigned_approver_name: str | None = None,
    comment: str | None = None,
    error: str | None = None,
    scheduled_at: str | None = None,
    scheduled_timezone: str | None = None,
    linkedin_post_url: str | None = None,
    action_url: str | None = None,
) -> dict[str, Any]:
    resolved_action_url = action_url or _build_action_url(
        event_name, campaign_id=campaign_id, content_id=content_id
    )
    slack_message = format_slack_message(
        event_name=event_name,
        target_audience=target_audience,
        severity=severity,
        headline=headline,
        summary=summary,
        campaign_name=campaign_name,
        content_title=content_title,
        platform=platform,
        status=status,
        actor=actor,
        assigned_approver_name=assigned_approver_name,
        comment=comment,
        error=error,
        scheduled_at=scheduled_at,
        scheduled_timezone=scheduled_timezone,
        linkedin_post_url=linkedin_post_url,
        action_url=resolved_action_url,
    )
    return {
        "event": event_name,
        "targetAudience": target_audience,
        "notifyTeamChannel": target_audience in ("team", "both"),
        "notifyApproversChannel": target_audience in ("approvers", "both"),
        "severity": severity,
        "headline": headline,
        "summary": summary,
        "message": slack_message,
        "campaignId": campaign_id or None,
        "campaignName": campaign_name or None,
        "contentId": content_id or None,
        "contentTitle": content_title or None,
        "platform": platform or None,
        "status": status or None,
        "actor": actor or None,
        "assignedApproverName": assigned_approver_name or None,
        "comment": comment or "",
        "error": error or "",
        "scheduledAt": scheduled_at or None,
        "scheduledTimeZone": scheduled_timezone or None,
        "linkedinPostUrl": linkedin_post_url or None,
        "actionUrl": resolved_action_url,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


def send_webhook_request(webhook_url: str, webhook_secret: str, payload: dict[str, Any]) -> tuple[int, str]:
    clean_url = validate_webhook_url(webhook_url)
    headers = {"Content-Type": "application/json"}
    if webhook_secret:
        headers["X-MarketFlow-Secret"] = webhook_secret
    response = httpx.post(
        clean_url,
        json=payload,
        headers=headers,
        timeout=config.NOTIFICATION_TIMEOUT_SECONDS,
    )
    response.raise_for_status()
    return response.status_code, response.text[:300]


def _safe_post_webhook(webhook_url: str, webhook_secret: str, payload: dict[str, Any]) -> None:
    try:
        send_webhook_request(webhook_url, webhook_secret, payload)
    except Exception as exc:
        logger.warning(
            "n8n notification webhook delivery failed for event '%s': %s",
            payload.get("event"),
            exc,
        )


def _deliver_payload(webhook_url: str, webhook_secret: str, payload: dict[str, Any]) -> None:
    thread = threading.Thread(
        target=_safe_post_webhook,
        args=(webhook_url, webhook_secret, payload),
        daemon=True,
    )
    thread.start()


def _build_relative_action_url(
    event_name: str, *, campaign_id: str | None = None, content_id: str | None = None
) -> str:
    if event_name == "submitted_for_approval":
        return f"/approvals?contentId={content_id}" if content_id else "/approvals"
    if event_name in ("drafts_generated", "changes_requested", "content_rejected"):
        if campaign_id and content_id:
            return f"/create?campaignId={campaign_id}&contentId={content_id}"
        if campaign_id:
            return f"/create?campaignId={campaign_id}"
        return "/create"
    if event_name in ("linkedin_token_expiring", "linkedin_token_expired"):
        return "/settings#settings-integrations"
    if event_name == "manual_publish_due" and content_id:
        return f"/library?contentId={content_id}"
    return "/library"


def _record_in_app_notification(
    db: Session,
    *,
    event_name: str,
    target_audience: str,
    severity: str,
    headline: str,
    summary: str,
    campaign_id: str | None = None,
    content_id: str | None = None,
) -> None:
    try:
        row = InAppNotification(
            notification_id=f"ntf-{uuid.uuid4().hex[:10]}",
            event=event_name,
            target_audience=target_audience,
            severity=severity,
            title=(headline or event_name)[:300],
            description=(summary or "").strip()[:600],
            action_url=_build_relative_action_url(
                event_name, campaign_id=campaign_id, content_id=content_id
            ),
            read_by_user_ids=[],
        )
        db.add(row)
        db.commit()
    except Exception as exc:
        logger.warning("Failed to record in-app notification '%s': %s", event_name, exc)
        try:
            db.rollback()
        except Exception:
            pass


def list_in_app_notifications(db: Session, user: User, limit: int = 25) -> dict[str, Any]:
    allowed_audiences = ("team", "approvers", "both") if user.role == "approver" else ("team", "both")
    rows = (
        db.execute(
            select(InAppNotification)
            .where(InAppNotification.target_audience.in_(allowed_audiences))
            .order_by(InAppNotification.created_at.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )
    items: list[dict[str, Any]] = []
    unread_count = 0
    for row in rows:
        is_unread = user.user_id not in (row.read_by_user_ids or [])
        if is_unread:
            unread_count += 1
        items.append(
            {
                "id": row.notification_id,
                "event": row.event,
                "severity": row.severity,
                "title": row.title,
                "description": row.description,
                "actionUrl": row.action_url or "/library",
                "unread": is_unread,
                "createdAt": row.created_at.isoformat() if row.created_at else "",
            }
        )
    return {"items": items, "unreadCount": unread_count}


def mark_in_app_notification_read(db: Session, notification_id: str, user_id: str) -> bool:
    row = db.get(InAppNotification, notification_id)
    if not row:
        return False
    readers = list(row.read_by_user_ids or [])
    if user_id not in readers:
        readers.append(user_id)
        row.read_by_user_ids = readers
        db.commit()
    return True


def mark_all_in_app_notifications_read(db: Session, user: User) -> int:
    allowed_audiences = ("team", "approvers", "both") if user.role == "approver" else ("team", "both")
    rows = (
        db.execute(
            select(InAppNotification).where(InAppNotification.target_audience.in_(allowed_audiences))
        )
        .scalars()
        .all()
    )
    updated = 0
    for row in rows:
        readers = list(row.read_by_user_ids or [])
        if user.user_id not in readers:
            readers.append(user.user_id)
            row.read_by_user_ids = readers
            updated += 1
    if updated:
        db.commit()
    return updated


def dispatch_notification(
    db: Session,
    event_name: str,
    *,
    headline: str,
    summary: str,
    item: ContentItem | None = None,
    campaign_id: str | None = None,
    campaign_name: str | None = None,
    platform: str | None = None,
    status: str | None = None,
    actor: str | None = None,
    assigned_approver_name: str | None = None,
    comment: str | None = None,
    error: str | None = None,
    scheduled_at: str | None = None,
    scheduled_timezone: str | None = None,
    linkedin_post_url: str | None = None,
) -> bool:
    meta = EVENT_METADATA.get(event_name)
    if not meta:
        return False

    # Always persist in-app notification so the TopBar bell stays live even if Slack is paused
    _record_in_app_notification(
        db,
        event_name=event_name,
        target_audience=meta["targetAudience"],
        severity=meta["severity"],
        headline=headline,
        summary=summary,
        campaign_id=(item.campaign_id if item else campaign_id),
        content_id=(item.content_id if item else None),
    )

    settings = get_or_create_notification_settings(db)
    clean_url, webhook_secret = get_env_webhook_config()
    if not settings.enabled or not clean_url:
        return False

    events = normalized_event_preferences(settings.events)
    if not events.get(meta["preferenceKey"], True):
        return False

    payload = build_notification_payload(
        event_name=event_name,
        target_audience=meta["targetAudience"],
        severity=meta["severity"],
        headline=headline,
        summary=summary,
        campaign_id=(item.campaign_id if item else campaign_id),
        campaign_name=(item.campaign_name if item else campaign_name),
        content_id=(item.content_id if item else None),
        content_title=(item.title if item else None),
        platform=(item.platform if item else platform),
        status=(item.status if item else status),
        actor=actor,
        assigned_approver_name=(
            assigned_approver_name
            if assigned_approver_name is not None
            else (item.assigned_approver_name if item else None)
        ),
        comment=comment,
        error=error,
        scheduled_at=(scheduled_at if scheduled_at is not None else (item.scheduled_at if item else None)),
        scheduled_timezone=(
            scheduled_timezone
            if scheduled_timezone is not None
            else (item.scheduled_timezone if item else None)
        ),
        linkedin_post_url=(
            linkedin_post_url
            if linkedin_post_url is not None
            else (item.linkedin_post_url if item else None)
        ),
    )

    _deliver_payload(clean_url, webhook_secret, payload)
    return True


def notify_linkedin_expiry_if_needed(
    db: Session,
    *,
    member_name: str | None,
    days_until: int | None,
    expiring_soon: bool,
    needs_reconnect: bool,
) -> bool:
    """Sends a daily-throttled Approvers-only Slack alert when LinkedIn needs attention."""
    settings = get_or_create_notification_settings(db)
    if not needs_reconnect and not expiring_soon:
        if settings.last_expiry_alert_kind or settings.last_expiry_alert_at:
            settings.last_expiry_alert_kind = ""
            settings.last_expiry_alert_at = None
            db.commit()
        return False

    kind = "expired" if needs_reconnect else "expiring_soon"
    now = datetime.now(timezone.utc)
    if settings.last_expiry_alert_kind == kind and settings.last_expiry_alert_at:
        last_at = settings.last_expiry_alert_at
        if last_at.tzinfo is None:
            last_at = last_at.replace(tzinfo=timezone.utc)
        if (now - last_at).total_seconds() < 86400:
            return False

    settings.last_expiry_alert_kind = kind
    settings.last_expiry_alert_at = now
    db.commit()

    account_label = member_name or "Connected LinkedIn account"
    if needs_reconnect:
        return dispatch_notification(
            db,
            "linkedin_token_expired",
            headline="LinkedIn connection expired — reconnect needed",
            summary=f"{account_label}'s LinkedIn session has expired. Scheduled LinkedIn posts cannot auto-publish until an Approver reconnects.",
            platform="LinkedIn",
            status="Reconnect Required",
            actor="MarketFlow Monitor",
        )

    days_label = f"{days_until} day" if days_until == 1 else f"{days_until} days"
    return dispatch_notification(
        db,
        "linkedin_token_expiring",
        headline=f"LinkedIn token expiring in {days_label}",
        summary=f"{account_label}'s LinkedIn connection expires in {days_label}. Reconnect soon in Settings to avoid missed scheduled posts.",
        platform="LinkedIn",
        status="Expiring Soon",
        actor="MarketFlow Monitor",
    )
