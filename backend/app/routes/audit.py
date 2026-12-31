from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import ContentItem, User
from ..schemas import (
    AuditLogEntryResponse,
    AuditLogResponse,
    AuditLogSummaryResponse,
)
from ..services.auth import get_current_user

router = APIRouter(prefix="/api/audit-log", tags=["audit-log"])


def _classify_action(action: str) -> str:
    lowered = (action or "").lower()
    if any(word in lowered for word in ("publish", "linkedin", "sent email", "email send")):
        return "publishing"
    if any(word in lowered for word in ("approve", "reject", "change", "review", "submitted")):
        return "approval"
    if any(word in lowered for word in ("schedule", "reschedule")):
        return "scheduling"
    if any(word in lowered for word in ("generat", "regenerat")):
        return "generation"
    return "other"


def _parse_event_sort_ts(entry: dict, fallback_dt: datetime | None, index: int) -> tuple[float, int]:
    raw_ts = entry.get("timestamp")
    if isinstance(raw_ts, str) and raw_ts.strip():
        try:
            dt = datetime.fromisoformat(raw_ts.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt.timestamp(), index
        except ValueError:
            pass

    raw_created = entry.get("createdAt")
    if isinstance(raw_created, str) and raw_created.strip():
        for fmt in ("%b %d, %Y at %I:%M %p", "%b %d, %Y"):
            try:
                dt = datetime.strptime(raw_created.strip(), fmt).replace(tzinfo=timezone.utc)
                return dt.timestamp(), index
            except ValueError:
                continue

    fallback_ts = fallback_dt.timestamp() if fallback_dt else 0.0
    return fallback_ts, index


@router.get("", response_model=AuditLogResponse)
def get_audit_log(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    platform: str | None = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns a chronological audit trail of approvals, scheduling, and publishing events."""
    items = db.query(ContentItem).all()

    all_entries: list[tuple[tuple[float, int], AuditLogEntryResponse]] = []
    for item in items:
        history = list(item.activity_history or [])
        for idx, act in enumerate(history):
            if not isinstance(act, dict):
                continue
            action_text = str(act.get("action") or "Updated")
            actor_text = str(act.get("actor") or "System")
            note_text = str(act.get("note") or "")
            created_at = str(act.get("createdAt") or "")
            raw_ts = act.get("timestamp")
            event_category = _classify_action(action_text)

            entry = AuditLogEntryResponse(
                id=str(act.get("id") or f"{item.content_id}-{idx}"),
                content_id=item.content_id,
                title=item.title,
                campaign_id=item.campaign_id,
                campaignName=item.campaign_name,
                platform=item.platform,
                currentStatus=item.status,
                actor=actor_text,
                action=action_text,
                category=event_category,  # type: ignore[arg-type]
                note=note_text,
                createdAt=created_at,
                timestamp=str(raw_ts) if raw_ts else None,
                linkedinPostUrl=item.linkedin_post_url,
                publishError=item.publish_error,
            )
            sort_key = _parse_event_sort_ts(act, item.updated_at, idx)
            all_entries.append((sort_key, entry))

    all_entries.sort(key=lambda pair: pair[0], reverse=True)
    ordered = [pair[1] for pair in all_entries]

    summary = AuditLogSummaryResponse(
        total=len(ordered),
        approvals=sum(1 for e in ordered if e.category == "approval"),
        publishes=sum(
            1
            for e in ordered
            if e.category == "publishing" and "failed" not in e.action.lower()
        ),
        failures=sum(1 for e in ordered if "failed" in e.action.lower()),
        scheduling=sum(1 for e in ordered if e.category == "scheduling"),
    )

    query = (search or "").strip().lower()
    cat_filter = (category or "").strip().lower()
    plat_filter = (platform or "").strip()

    filtered: list[AuditLogEntryResponse] = []
    for entry in ordered:
        if plat_filter and plat_filter != "All" and entry.platform != plat_filter:
            continue
        if cat_filter and cat_filter != "all":
            if cat_filter == "failures":
                if "failed" not in entry.action.lower():
                    continue
            elif entry.category != cat_filter:
                continue
        if query:
            haystack = " ".join(
                [entry.title, entry.campaignName, entry.actor, entry.action, entry.note]
            ).lower()
            if query not in haystack:
                continue
        filtered.append(entry)

    return AuditLogResponse(entries=filtered, summary=summary)
