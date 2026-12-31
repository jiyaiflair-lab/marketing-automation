from datetime import datetime, timezone
import time
import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import config
from ..config import GENERATION_DELAY_SECONDS
from ..database import SessionLocal, get_db
from ..models import Campaign, ContentItem, GenerationRequest, User
from ..schemas import (
    CancelScheduleRequest,
    ContentItemPayload,
    ContentItemResponse,
    GenerateContentRequest,
    GenerateImageRequest,
    GenerationStatusResponse,
    ImageConfigStatusResponse,
    MarkPublishedRequest,
    MoveContentCampaignRequest,
    RegenerateDraftRequest,
    ScheduleContentRequest,
    UploadImageRequest,
)
from ..services.ai_router import has_configured_ai_provider
from ..services.auth import get_current_user, require_approver, resolve_approver
from ..services.draft_generator import build_content_title, generate_channel_draft_with_meta
from ..services.google_calendar import (
    GoogleTokenRevokedError,
    delete_google_event_for_content,
    sync_scheduled_event_to_google,
)
from ..services.image_generator import (
    ImageGenerationError,
    ImageGenerationNotConfiguredError,
    build_image_prompt,
    delete_media_file,
    generate_image_bytes,
    get_channel_dimensions,
    get_image_mode,
    is_cloudflare_image_configured,
    process_uploaded_image,
    save_generated_image,
)
from ..services.linkedin import (
    LinkedInPublishError,
    normalize_timezone,
    publish_content_item_to_linkedin,
)
from ..services.notifications import dispatch_notification
from ..services.pinecone_rag import (
    safe_delete_source_async,
    safe_index_campaign_async,
    safe_index_content_async,
)
from ..services.serializers import content_to_response, generation_to_response

router = APIRouter(prefix="/api/content", tags=["content"])


def _display_date() -> str:
    return datetime.now().strftime("%b %-d, %Y")


def _display_datetime() -> str:
    return datetime.now().strftime("%b %-d, %Y at %-I:%M %p")


LOCKED_FOR_CREATOR_STATUSES = (
    "Pending Approval",
    "Approved",
    "Scheduled",
    "Ready to Publish",
    "Publishing",
    "Published",
)
APPROVER_ONLY_TARGET_STATUSES = (
    "Approved",
    "Scheduled",
    "Ready to Publish",
    "Publishing",
    "Published",
)


def process_generation_request(
    request_id: str,
    session_factory=SessionLocal,
    actor_id: str | None = None,
    actor_name: str | None = None,
    mode: str = "append",
) -> None:
    """Background worker updating status Queued -> Processing -> Completed/Failed and persisting drafts."""
    db = session_factory()
    try:
        req = db.get(GenerationRequest, request_id)
        if not req:
            return

        req.status = "Processing"
        db.commit()

        if GENERATION_DELAY_SECONDS > 0 and not has_configured_ai_provider():
            time.sleep(GENERATION_DELAY_SECONDS)

        campaign = db.get(Campaign, req.campaign_id)
        if not campaign:
            req.status = "Failed"
            req.error_message = f"Campaign '{req.campaign_id}' no longer exists."
            db.commit()
            return

        effective_instructions = (
            req.additional_instructions
            if req.additional_instructions is not None and req.additional_instructions.strip() != ""
            else campaign.additional_instructions
        )

        existing_items = (
            db.query(ContentItem)
            .filter(ContentItem.campaign_id == campaign.campaign_id)
            .all()
        )
        existing_counts_by_platform: dict[str, int] = {}
        draft_by_platform: dict[str, ContentItem] = {}
        for item in existing_items:
            existing_counts_by_platform[item.platform] = (
                existing_counts_by_platform.get(item.platform, 0) + 1
            )
            if item.status == "Draft" and item.platform not in draft_by_platform:
                draft_by_platform[item.platform] = item

        today_str = _display_date()
        now_dt_str = _display_datetime()
        created_or_updated_items: list[ContentItem] = []

        for channel in req.channels:
            draft_text, provider_name, model_name = generate_channel_draft_with_meta(
                campaign_name=campaign.campaign_name,
                product_name=campaign.product_name,
                product_description=campaign.product_description,
                target_audience=campaign.target_audience,
                objective=campaign.objective,
                key_messages=campaign.key_messages,
                tone=campaign.tone,
                channel=channel,
                additional_instructions=effective_instructions,
                variation_index=0,
            )
            base_title = build_content_title(campaign.campaign_name, campaign.product_name, channel)
            existing_count = existing_counts_by_platform.get(channel, 0)
            prev = draft_by_platform.get(channel) if mode == "replace_draft" else None
            provider_note = f"Request {req.request_id} via {provider_name} ({model_name})"

            if prev:
                prev.request_id = req.request_id
                if not prev.title:
                    prev.title = base_title
                prev.campaign_name = campaign.campaign_name
                prev.date = today_str
                prev.submitted_at = None
                prev.scheduled_at = None
                prev.scheduled_timezone = "UTC"
                prev.linkedin_post_id = None
                prev.linkedin_post_url = None
                prev.published_at = None
                prev.publish_error = None
                prev.status = "Draft"
                prev.text = draft_text
                prev.generated_text = draft_text
                prev.variation_index = 0
                prev.is_edited = False
                prev.assigned_approver_id = campaign.assigned_approver_id
                prev.assigned_approver_name = campaign.assigned_approver_name
                if actor_id:
                    prev.created_by_id = actor_id
                if actor_name:
                    prev.created_by_name = actor_name
                prev.activity_history = [
                    *(prev.activity_history or []),
                    {
                        "id": f"act-{uuid.uuid4().hex[:8]}",
                        "actor": actor_name or "MarketFlow AI",
                        "action": "Regenerated campaign draft",
                        "note": provider_note,
                        "createdAt": now_dt_str,
                        "timestamp": datetime.now(timezone.utc).isoformat(),
                    },
                ]
                created_or_updated_items.append(prev)
            else:
                next_num = existing_count + 1
                title = base_title if next_num == 1 else f"{base_title} #{next_num}"
                existing_counts_by_platform[channel] = next_num
                new_item = ContentItem(
                    content_id=f"cnt-{uuid.uuid4().hex[:8]}",
                    campaign_id=campaign.campaign_id,
                    request_id=req.request_id,
                    title=title,
                    campaign_name=campaign.campaign_name,
                    platform=channel,
                    date=today_str,
                    submitted_at=None,
                    scheduled_at=None,
                    status="Draft",
                    text=draft_text,
                    generated_text=draft_text,
                    variation_index=0,
                    is_edited=False,
                    reviewer_comments=[],
                    created_by_id=actor_id,
                    created_by_name=actor_name,
                    assigned_approver_id=campaign.assigned_approver_id,
                    assigned_approver_name=campaign.assigned_approver_name,
                    activity_history=[
                        {
                            "id": f"act-{uuid.uuid4().hex[:8]}",
                            "actor": actor_name or "MarketFlow AI",
                            "action": "Generated draft",
                            "note": provider_note,
                            "createdAt": now_dt_str,
                            "timestamp": datetime.now(timezone.utc).isoformat(),
                        }
                    ],
                )
                db.add(new_item)
                created_or_updated_items.append(new_item)

        req.status = "Completed"
        req.error_message = None
        db.commit()
        if created_or_updated_items:
            channel_list = ", ".join(req.channels)
            dispatch_notification(
                db,
                "drafts_generated",
                headline=f"New drafts ready for {campaign.campaign_name}",
                summary=(
                    f"{actor_name or 'MarketFlow AI'} generated {len(created_or_updated_items)} "
                    f"draft(s) for {campaign.campaign_name} ({channel_list})."
                ),
                item=created_or_updated_items[0],
                actor=actor_name or "MarketFlow AI",
            )
    except Exception as exc:  # pragma: no cover - defensive failure handler
        db.rollback()
        failed_req = db.get(GenerationRequest, request_id)
        if failed_req:
            failed_req.status = "Failed"
            failed_req.error_message = str(exc)
            db.commit()
    finally:
        db.close()


@router.post(
    "/generate",
    response_model=GenerationStatusResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def trigger_content_generation(
    payload: GenerateContentRequest,
    background_tasks: BackgroundTasks,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates and triggers an idempotent content generation request."""
    campaign = db.get(Campaign, payload.campaign_id)
    if not campaign:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Campaign '{payload.campaign_id}' was not found. Submit campaign details first.",
        )

    existing_req = (
        db.query(GenerationRequest)
        .filter(GenerationRequest.idempotency_key == payload.idempotency_key)
        .first()
    )
    if existing_req:
        results = (
            db.query(ContentItem)
            .filter(ContentItem.request_id == existing_req.request_id)
            .all()
            if existing_req.status == "Completed"
            else []
        )
        return generation_to_response(existing_req, results, duplicate=True)

    new_req = GenerationRequest(
        request_id=f"req-{uuid.uuid4().hex[:10]}",
        campaign_id=payload.campaign_id,
        idempotency_key=payload.idempotency_key,
        channels=list(payload.channels),
        additional_instructions=payload.additional_instructions.strip(),
        status="Queued",
    )

    try:
        db.add(new_req)
        db.commit()
        db.refresh(new_req)
    except IntegrityError:
        db.rollback()
        winner = (
            db.query(GenerationRequest)
            .filter(GenerationRequest.idempotency_key == payload.idempotency_key)
            .first()
        )
        if not winner:
            raise
        results = (
            db.query(ContentItem)
            .filter(ContentItem.request_id == winner.request_id)
            .all()
            if winner.status == "Completed"
            else []
        )
        return generation_to_response(winner, results, duplicate=True)

    session_factory = getattr(request.app.state, "session_factory", SessionLocal)
    background_tasks.add_task(
        process_generation_request,
        new_req.request_id,
        session_factory,
        current_user.user_id,
        current_user.name,
        payload.mode,
    )

    return generation_to_response(new_req, [], duplicate=False)


@router.get("/generation/{request_id}", response_model=GenerationStatusResponse)
def get_generation_status(
    request_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns generation request status and generated content items once completed."""
    req = db.get(GenerationRequest, request_id)
    if not req:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Generation request '{request_id}' was not found.",
        )

    results = (
        db.query(ContentItem).filter(ContentItem.request_id == req.request_id).all()
        if req.status == "Completed"
        else []
    )
    return generation_to_response(req, results, duplicate=False)


@router.get("/image-config", response_model=ImageConfigStatusResponse)
def get_image_generation_config(_: User = Depends(get_current_user)):
    return ImageConfigStatusResponse(
        configured=is_cloudflare_image_configured(),
        model=config.CLOUDFLARE_IMAGE_MODEL,
        mode=get_image_mode(),
    )


@router.get("", response_model=list[ContentItemResponse])
def list_content_items(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Lists all content items across campaigns ordered by most recently updated."""
    items = db.query(ContentItem).order_by(ContentItem.updated_at.desc()).all()
    return [content_to_response(item) for item in items]


@router.put("/{content_id}", response_model=ContentItemResponse)
def upsert_content_item(
    content_id: str,
    payload: ContentItemPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Updates or creates a content item (edits, submissions) in PostgreSQL."""
    campaign = db.get(Campaign, payload.campaign_id)
    if not campaign:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Campaign '{payload.campaign_id}' was not found.",
        )

    existing = db.get(ContentItem, content_id, with_for_update=True)
    prev_status = existing.status if existing else None
    if current_user.role != "approver":
        if payload.status in APPROVER_ONLY_TARGET_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only an Approver can approve, schedule, or publish content.",
            )
        if existing and existing.status in LOCKED_FOR_CREATOR_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Creators cannot edit content while status is '{existing.status}'.",
            )

    date_value = payload.date or _display_date()

    # Resolve assigned approver: payload override -> existing/campaign -> creator's default
    if payload.assignedApproverId is not None:
        assigned_id, assigned_name = resolve_approver(db, payload.assignedApproverId)
    elif existing and existing.assigned_approver_id:
        assigned_id, assigned_name = (
            existing.assigned_approver_id,
            existing.assigned_approver_name,
        )
    elif campaign.assigned_approver_id:
        assigned_id, assigned_name = (
            campaign.assigned_approver_id,
            campaign.assigned_approver_name,
        )
    elif current_user.default_approver_id:
        assigned_id, assigned_name = resolve_approver(db, current_user.default_approver_id)
    else:
        assigned_id, assigned_name = None, None

    if existing:
        existing.campaign_id = payload.campaign_id
        if payload.request_id is not None:
            existing.request_id = payload.request_id
        existing.title = payload.title
        existing.campaign_name = payload.campaignName
        existing.platform = payload.platform
        existing.date = date_value
        existing.submitted_at = payload.submittedAt
        existing.scheduled_at = payload.scheduledAt
        if payload.scheduledTimeZone:
            existing.scheduled_timezone = normalize_timezone(payload.scheduledTimeZone)
        existing.status = payload.status
        existing.text = payload.text
        existing.generated_text = payload.generatedText
        existing.variation_index = payload.variationIndex
        existing.is_edited = payload.isEdited
        existing.email_subject = payload.emailSubject
        existing.email_target_tags = list(payload.emailTargetTags or [])
        existing.reviewer_comments = list(payload.reviewerComments)
        existing.activity_history = list(payload.activityHistory)
        existing.assigned_approver_id = assigned_id
        existing.assigned_approver_name = assigned_name
        record = existing
    else:
        record = ContentItem(
            content_id=content_id,
            campaign_id=payload.campaign_id,
            request_id=payload.request_id,
            title=payload.title,
            campaign_name=payload.campaignName,
            platform=payload.platform,
            date=date_value,
            submitted_at=payload.submittedAt,
            scheduled_at=payload.scheduledAt,
            scheduled_timezone=normalize_timezone(payload.scheduledTimeZone),
            status=payload.status,
            text=payload.text,
            generated_text=payload.generatedText,
            variation_index=payload.variationIndex,
            is_edited=payload.isEdited,
            email_subject=payload.emailSubject,
            email_target_tags=list(payload.emailTargetTags or []),
            reviewer_comments=list(payload.reviewerComments),
            activity_history=list(payload.activityHistory),
            created_by_id=current_user.user_id,
            created_by_name=current_user.name,
            assigned_approver_id=assigned_id,
            assigned_approver_name=assigned_name,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    if record.status == "Pending Approval" and prev_status != "Pending Approval":
        reviewer_hint = (
            f" Assigned approver: {record.assigned_approver_name}."
            if record.assigned_approver_name
            else ""
        )
        dispatch_notification(
            db,
            "submitted_for_approval",
            headline=f"{record.platform} post awaiting review: {record.title}",
            summary=(
                f"{current_user.name} submitted \"{record.title}\" for approval.{reviewer_hint}"
            ),
            item=record,
            actor=current_user.name,
        )
    return content_to_response(record)


@router.post("/{content_id}/regenerate", response_model=ContentItemResponse)
def regenerate_single_draft(
    content_id: str,
    payload: RegenerateDraftRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generates an alternate copy variation for a single existing content item."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published posts cannot be regenerated.",
        )
    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Creators cannot regenerate content while status is '{item.status}'.",
        )

    campaign = db.get(Campaign, item.campaign_id)
    if not campaign:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Campaign '{item.campaign_id}' was not found.",
        )

    next_variation = item.variation_index + 1
    instructions = (
        payload.additional_instructions
        if payload and payload.additional_instructions is not None
        else campaign.additional_instructions
    )

    try:
        new_text, provider_name, model_name = generate_channel_draft_with_meta(
            campaign_name=campaign.campaign_name,
            product_name=campaign.product_name,
            product_description=campaign.product_description,
            target_audience=campaign.target_audience,
            objective=campaign.objective,
            key_messages=campaign.key_messages,
            tone=campaign.tone,
            channel=item.platform,
            additional_instructions=instructions,
            variation_index=next_variation,
            previous_text=item.text,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    item.text = new_text
    item.generated_text = new_text
    item.variation_index = next_variation
    item.is_edited = False
    item.date = _display_date()
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": "MarketFlow AI",
            "action": "Regenerated single draft",
            "note": f"Variation {next_variation + 1} via {provider_name} ({model_name})",
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)


@router.post("/{content_id}/schedule", response_model=ContentItemResponse)
def schedule_content_item(
    content_id: str,
    payload: ScheduleContentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Schedules or reschedules an Approved/Scheduled item in PostgreSQL and syncs to Google Calendar."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if item.status not in ("Approved", "Scheduled", "Failed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only Approved, Scheduled, or Failed items can be scheduled (current status: {item.status}).",
        )

    try:
        parsed_dt = datetime.strptime(payload.scheduledAt[:16], "%Y-%m-%dT%H:%M")
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Invalid scheduledAt datetime format. Expected YYYY-MM-DDTHH:MM.",
        ) from exc

    is_reschedule = item.status == "Scheduled" and bool(item.scheduled_at)

    try:
        google_event_id, google_calendar_id = sync_scheduled_event_to_google(
            db, item, payload.scheduledAt, payload.timeZone
        )
    except GoogleTokenRevokedError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to sync event to Google Calendar: {exc}",
        ) from exc

    item.status = "Scheduled"
    item.scheduled_at = payload.scheduledAt[:16]
    item.scheduled_timezone = normalize_timezone(payload.timeZone)
    item.publish_error = None
    item.date = parsed_dt.strftime("%b %-d, %Y")
    if google_event_id:
        item.google_event_id = google_event_id
        item.google_calendar_id = google_calendar_id

    actor = current_user.name or (payload.actor or "").strip() or "Approver"
    slot_label = parsed_dt.strftime("%b %-d, %Y at %-I:%M %p")
    action_label = "Rescheduled" if is_reschedule else "Scheduled"
    note_text = f"{action_label} for {slot_label}"
    if google_event_id:
        note_text = f"{note_text} (synced to Google Calendar)"

    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": actor,
            "action": action_label,
            "note": note_text,
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    dispatch_notification(
        db,
        "content_scheduled",
        headline=f"{item.platform} post {action_label.lower()}: {item.title}",
        summary=f"{actor} {action_label.lower()} \"{item.title}\" for {slot_label} ({item.scheduled_timezone}).",
        item=item,
        actor=actor,
    )
    return content_to_response(item)


@router.post("/{content_id}/cancel-schedule", response_model=ContentItemResponse)
def cancel_content_schedule_item(
    content_id: str,
    payload: CancelScheduleRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Cancels scheduling on a Scheduled item, returns it to Approved, and removes Google event."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published items cannot be unscheduled.",
        )

    delete_google_event_for_content(db, item)

    actor = current_user.name or ((payload.actor if payload else "") or "").strip() or "Approver"
    item.status = "Approved"
    item.scheduled_at = None
    item.scheduled_timezone = "UTC"
    item.publish_error = None
    item.google_event_id = None
    item.google_calendar_id = None
    item.date = _display_date()
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": actor,
            "action": "Schedule cancelled",
            "note": "Returned to Approved",
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)


@router.post("/{content_id}/revert-to-draft", response_model=ContentItemResponse)
def revert_content_to_draft_item(
    content_id: str,
    payload: CancelScheduleRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Returns an Approved or Scheduled item to Draft and removes any Google Calendar event."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published items cannot be reverted to Draft.",
        )

    prev_status = item.status
    delete_google_event_for_content(db, item)

    actor = current_user.name or ((payload.actor if payload else "") or "").strip() or "Approver"
    item.status = "Draft"
    item.scheduled_at = None
    item.scheduled_timezone = "UTC"
    item.publish_error = None
    item.google_event_id = None
    item.google_calendar_id = None
    item.date = _display_date()
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": actor,
            "action": "Returned to Draft for editing",
            "note": f"Previous status: {prev_status}",
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    safe_delete_source_async("post", item.content_id)
    return content_to_response(item)


@router.post("/{content_id}/mark-published", response_model=ContentItemResponse)
def mark_content_published(
    content_id: str,
    payload: MarkPublishedRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Marks a manual-channel post (e.g. Instagram, Internal Announcement) as Published."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.status == "Published":
        return content_to_response(item)
    if item.status not in ("Approved", "Scheduled", "Ready to Publish", "Failed"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only Approved, Scheduled, Ready to Publish, or Failed items can be marked Published (current status: {item.status}).",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    post_url = ((payload.postUrl if payload else "") or "").strip() or None
    custom_note = ((payload.note if payload else "") or "").strip()
    note_parts = [p for p in [f"Live URL: {post_url}" if post_url else "", custom_note] if p]

    item.status = "Published"
    item.published_at = now_iso
    item.publish_error = None
    actor = current_user.name or "Approver"
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": actor,
            "action": f"Marked as Published ({item.platform})",
            "note": " · ".join(note_parts) or "Manually published.",
            "createdAt": _display_datetime(),
            "timestamp": now_iso,
        },
    ]
    db.commit()
    db.refresh(item)
    safe_index_content_async(item)

    dispatch_notification(
        db,
        "content_published",
        headline=f"Published on {item.platform}: {item.title}",
        summary=f"{actor} marked \"{item.title}\" as published on {item.platform}."
        + (f"\nLive post: {post_url}" if post_url else ""),
        item=item,
        actor=actor,
    )
    return content_to_response(item)


@router.delete("/{content_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_content_item(
    content_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Deletes a content item from PostgreSQL and cleans up any linked Google Calendar event."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Creators cannot delete content while status is '{item.status}'.",
        )
    delete_google_event_for_content(db, item)
    delete_media_file(item.image_url)
    db.delete(item)
    db.commit()
    safe_delete_source_async("post", content_id)
    return None


@router.post("/{content_id}/generate-image", response_model=ContentItemResponse)
def generate_post_image(
    content_id: str,
    payload: GenerateImageRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Generates and attaches an AI image for a content item via Cloudflare Workers AI."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published posts cannot be modified.",
        )
    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Creators cannot modify images while status is '{item.status}'.",
        )

    campaign = db.get(Campaign, item.campaign_id)
    prompt = build_image_prompt(
        item,
        campaign,
        custom_prompt=payload.prompt if payload else None,
        style=payload.style if payload else "",
        aspect_ratio=payload.aspectRatio if payload else None,
    )
    width, height = get_channel_dimensions(
        item.platform,
        payload.aspectRatio if payload else None,
    )

    try:
        image_bytes, mime_type = generate_image_bytes(prompt, width=width, height=height)
    except ImageGenerationNotConfiguredError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except ImageGenerationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    old_image_url = item.image_url
    new_image_url = save_generated_image(item.content_id, image_bytes, mime_type)
    delete_media_file(old_image_url)

    item.image_url = new_image_url
    item.image_prompt = prompt
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": current_user.name,
            "action": "Generated post image",
            "note": prompt[:140],
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)


@router.post("/{content_id}/upload-image", response_model=ContentItemResponse)
def upload_post_image(
    content_id: str,
    payload: UploadImageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Uploads and attaches a custom user image to a content item."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published posts cannot be modified.",
        )
    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Creators cannot upload images while status is '{item.status}'.",
        )

    try:
        image_bytes, mime_type = process_uploaded_image(payload.imageData)
    except ImageGenerationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if item.image_url:
        delete_media_file(item.image_url)

    new_image_url = save_generated_image(item.content_id, image_bytes, mime_type)
    safe_name = (payload.filename or "custom-image").strip()[:120]

    item.image_url = new_image_url
    item.image_prompt = None
    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": current_user.name,
            "action": "Uploaded custom image",
            "note": safe_name,
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)


@router.delete("/{content_id}/image", response_model=ContentItemResponse)
def remove_post_image(
    content_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Removes an attached image from a content item."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.status == "Published":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Published posts cannot be modified.",
        )
    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Creators cannot remove images while status is '{item.status}'.",
        )

    if item.image_url:
        delete_media_file(item.image_url)
        item.image_url = None
        item.image_prompt = None
        item.activity_history = [
            *(item.activity_history or []),
            {
                "id": f"act-{uuid.uuid4().hex[:8]}",
                "actor": current_user.name,
                "action": "Removed post image",
                "note": "",
                "createdAt": _display_datetime(),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            },
        ]
        db.commit()
        db.refresh(item)

    return content_to_response(item)


@router.post("/{content_id}/move-campaign", response_model=ContentItemResponse)
def move_content_to_campaign(
    content_id: str,
    payload: MoveContentCampaignRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Moves a content item to another existing campaign (or a newly created campaign) without altering copy/status."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )

    if current_user.role != "approver" and item.status in LOCKED_FOR_CREATOR_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Only an Approver can move posts while status is '{item.status}'.",
        )

    source_campaign = db.get(Campaign, item.campaign_id)
    target_campaign: Campaign | None = None

    clean_new_name = (payload.newCampaignName or "").strip()
    clean_target_id = (payload.targetCampaignId or "").strip()

    if clean_new_name:
        target_campaign = Campaign(
            campaign_id=f"cmp-{uuid.uuid4().hex[:8]}",
            campaign_name=clean_new_name,
            product_name=(source_campaign.product_name if source_campaign else clean_new_name),
            product_description=(source_campaign.product_description if source_campaign else ""),
            target_audience=(source_campaign.target_audience if source_campaign else ""),
            objective=(source_campaign.objective if source_campaign else "Brand Awareness"),
            key_messages=(source_campaign.key_messages if source_campaign else ""),
            tone=(source_campaign.tone if source_campaign else "Professional"),
            channels=(
                list(source_campaign.channels)
                if source_campaign and source_campaign.channels
                else [item.platform]
            ),
            additional_instructions=(
                source_campaign.additional_instructions if source_campaign else ""
            ),
            sheet_synced=True,
            last_synced_at=datetime.now(timezone.utc).isoformat(),
            created_by_id=current_user.user_id,
            created_by_name=current_user.name,
            assigned_approver_id=(
                source_campaign.assigned_approver_id if source_campaign else None
            ),
            assigned_approver_name=(
                source_campaign.assigned_approver_name if source_campaign else None
            ),
        )
        db.add(target_campaign)
        db.flush()
    elif clean_target_id:
        target_campaign = db.get(Campaign, clean_target_id)
        if not target_campaign:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Target campaign '{clean_target_id}' was not found.",
            )
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Choose an existing target campaign or enter a new campaign name.",
        )

    if target_campaign.campaign_id == item.campaign_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This post is already listed under the selected campaign.",
        )

    old_campaign_name = item.campaign_name
    item.campaign_id = target_campaign.campaign_id
    item.campaign_name = target_campaign.campaign_name

    if payload.updateTitlePrefix and old_campaign_name and item.title.startswith(old_campaign_name):
        item.title = f"{target_campaign.campaign_name}{item.title[len(old_campaign_name):]}"

    # Unsubmitted drafts adopt the target campaign's assigned approver; in-flight/live items keep theirs
    if item.status in ("Draft", "Changes Requested", "Rejected"):
        item.assigned_approver_id = target_campaign.assigned_approver_id
        item.assigned_approver_name = target_campaign.assigned_approver_name

    # Keep Google Calendar event description synced if Scheduled
    if item.status == "Scheduled" and item.google_event_id and item.scheduled_at:
        try:
            sync_scheduled_event_to_google(
                db,
                item,
                item.scheduled_at,
                item.scheduled_timezone or "UTC",
            )
        except Exception:
            pass

    item.activity_history = [
        *(item.activity_history or []),
        {
            "id": f"act-{uuid.uuid4().hex[:8]}",
            "actor": current_user.name,
            "action": "Moved campaign",
            "note": f"From '{old_campaign_name}' to '{target_campaign.campaign_name}'",
            "createdAt": _display_datetime(),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    ]

    db.commit()
    db.refresh(item)
    if clean_new_name:
        safe_index_campaign_async(target_campaign)
    safe_index_content_async(item)
    return content_to_response(item)


@router.post("/{content_id}/publish-linkedin", response_model=ContentItemResponse)
def publish_content_to_linkedin_now(
    content_id: str,
    payload: CancelScheduleRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_approver),
):
    """Publishes or retries a LinkedIn content item immediately on the connected personal profile."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    if item.platform != "LinkedIn":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only LinkedIn content items can be published to LinkedIn.",
        )

    actor = current_user.name or ((payload.actor if payload else "") or "").strip() or "Approver"
    try:
        updated = publish_content_item_to_linkedin(
            db,
            content_id,
            actor=actor,
            require_due=False,
        )
        return content_to_response(updated)
    except LinkedInPublishError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
