from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Campaign, ContentItem, User
from ..schemas import (
    ApprovalQueueResponse,
    ApprovalReviewRequest,
    ApprovalSummaryCounts,
    ContentItemResponse,
    ReassignApproverRequest,
)
from ..services.auth import get_current_user, require_approver, resolve_approver
from ..services.notifications import dispatch_notification
from ..services.pinecone_rag import safe_index_content_async
from ..services.serializers import campaign_to_response, content_to_response

router = APIRouter(prefix="/api/approvals", tags=["approvals"])

QUEUE_STATUSES = ("Pending Approval", "Changes Requested", "Approved", "Rejected")
STATUS_PRIORITY = {
    "Pending Approval": 0,
    "Changes Requested": 1,
    "Approved": 2,
    "Rejected": 3,
}


def _now_display_datetime() -> str:
    return datetime.now().strftime("%b %-d, %Y at %-I:%M %p")


@router.get("", response_model=ApprovalQueueResponse)
def list_approval_queue(
    search: str | None = Query(default=None),
    platform: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    assignment: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns real approval queue items, summary counts, and linked campaign briefs from PostgreSQL."""
    all_queue_items = (
        db.query(ContentItem)
        .filter(ContentItem.status.in_(QUEUE_STATUSES))
        .order_by(ContentItem.updated_at.desc())
        .all()
    )

    counts = ApprovalSummaryCounts(
        pendingApproval=sum(1 for item in all_queue_items if item.status == "Pending Approval"),
        approved=sum(1 for item in all_queue_items if item.status == "Approved"),
        rejected=sum(1 for item in all_queue_items if item.status == "Rejected"),
        changesRequested=sum(1 for item in all_queue_items if item.status == "Changes Requested"),
        assignedToMe=sum(
            1
            for item in all_queue_items
            if item.status == "Pending Approval"
            and item.assigned_approver_id == current_user.user_id
        ),
        unassigned=sum(
            1
            for item in all_queue_items
            if item.status == "Pending Approval" and not item.assigned_approver_id
        ),
    )

    query = (search or "").strip().lower()
    assign_filter = (assignment or "").strip().lower()
    filtered = []
    for item in all_queue_items:
        if query and query not in item.title.lower() and query not in item.campaign_name.lower():
            continue
        if platform and platform != "All" and item.platform != platform:
            continue
        if status_filter and status_filter != "All" and item.status != status_filter:
            continue
        if assign_filter == "mine" and item.assigned_approver_id != current_user.user_id:
            continue
        if assign_filter == "unassigned" and item.assigned_approver_id:
            continue
        filtered.append(item)

    filtered.sort(
        key=lambda item: (
            STATUS_PRIORITY.get(item.status, 9),
            -(item.updated_at.timestamp() if item.updated_at else 0.0),
        )
    )

    campaign_ids = {item.campaign_id for item in filtered if item.campaign_id}
    campaigns_by_id = {}
    if campaign_ids:
        campaign_rows = (
            db.query(Campaign).filter(Campaign.campaign_id.in_(campaign_ids)).all()
        )
        campaigns_by_id = {c.campaign_id: campaign_to_response(c) for c in campaign_rows}

    return ApprovalQueueResponse(
        items=[content_to_response(item) for item in filtered],
        campaigns=campaigns_by_id,
        counts=counts,
    )


@router.post("/{content_id}/review", response_model=ContentItemResponse)
def review_approval_item(
    content_id: str,
    payload: ApprovalReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Persists copy edits, Approve, Reject, or Request Changes decisions in PostgreSQL."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if payload.decision != "save_copy" and item.status != "Pending Approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only Pending Approval items can be reviewed (current status: {item.status}).",
        )

    comment_text = (payload.comment or "").strip()
    if payload.decision == "reject" and not comment_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A reason is required to reject content.",
        )
    if payload.decision == "request_changes" and not comment_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A comment is required when requesting changes.",
        )

    actor = current_user.name or (payload.actor or "").strip() or "Approver"
    now_str = _now_display_datetime()
    now_iso = datetime.now(timezone.utc).isoformat()
    next_history = list(item.activity_history or [])
    next_comments = list(item.reviewer_comments or [])

    if payload.text is not None and payload.text != item.text:
        item.text = payload.text
        item.is_edited = payload.text != (item.generated_text or "")
        next_history.append(
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "Edited copy during review",
                "note": "",
                "createdAt": now_str,
                "timestamp": now_iso,
            }
        )

    if payload.decision == "approve":
        item.status = "Approved"
        if comment_text:
            next_comments.append(
                {
                    "id": f"cmt-{uuid.uuid4().hex[:8]}",
                    "author": actor,
                    "action": "Approved",
                    "text": comment_text,
                    "createdAt": now_str,
                }
            )
        next_history.append(
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "Approved",
                "note": comment_text,
                "createdAt": now_str,
                "timestamp": now_iso,
            }
        )
    elif payload.decision == "reject":
        item.status = "Rejected"
        next_comments.append(
            {
                "id": f"cmt-{uuid.uuid4().hex[:8]}",
                "author": actor,
                "action": "Rejected",
                "text": comment_text,
                "createdAt": now_str,
            }
        )
        next_history.append(
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "Rejected",
                "note": comment_text,
                "createdAt": now_str,
                "timestamp": now_iso,
            }
        )
    elif payload.decision == "request_changes":
        item.status = "Changes Requested"
        next_comments.append(
            {
                "id": f"cmt-{uuid.uuid4().hex[:8]}",
                "author": actor,
                "action": "Changes Requested",
                "text": comment_text,
                "createdAt": now_str,
            }
        )
        next_history.append(
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": actor,
                "action": "Requested changes",
                "note": comment_text,
                "createdAt": now_str,
                "timestamp": now_iso,
            }
        )

    item.reviewer_comments = next_comments
    item.activity_history = next_history

    db.commit()
    db.refresh(item)
    if payload.decision == "approve":
        safe_index_content_async(item)
        dispatch_notification(
            db,
            "content_approved",
            headline=f"Approved: {item.title}",
            summary=f"{actor} approved \"{item.title}\" ({item.platform}) — ready to schedule.",
            item=item,
            actor=actor,
            comment=comment_text,
        )
    elif payload.decision == "reject":
        dispatch_notification(
            db,
            "content_rejected",
            headline=f"Rejected: {item.title}",
            summary=f"{actor} rejected \"{item.title}\" ({item.platform}): {comment_text}",
            item=item,
            actor=actor,
            comment=comment_text,
        )
    elif payload.decision == "request_changes":
        dispatch_notification(
            db,
            "changes_requested",
            headline=f"Changes requested: {item.title}",
            summary=f"{actor} requested changes on \"{item.title}\": {comment_text}",
            item=item,
            actor=actor,
            comment=comment_text,
        )
    return content_to_response(item)


@router.post("/{content_id}/reassign", response_model=ContentItemResponse)
def reassign_approval_item(
    content_id: str,
    payload: ReassignApproverRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Reassigns a queue item to a specific Approver (or back to the Any Approver pool)."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if item.status not in QUEUE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot reassign item with status '{item.status}'.",
        )

    new_id, new_name = resolve_approver(db, payload.approverId)
    item.assigned_approver_id = new_id
    item.assigned_approver_name = new_name

    now_str = _now_display_datetime()
    now_iso = datetime.now(timezone.utc).isoformat()
    note = f"Assigned to {new_name}" if new_name else "Moved to Any Approver pool"
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": current_user.name,
            "action": "Reassigned approver",
            "note": note,
            "createdAt": now_str,
            "timestamp": now_iso,
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)
