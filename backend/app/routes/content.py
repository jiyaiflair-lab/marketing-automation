from datetime import datetime
import time
import uuid
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import GENERATION_DELAY_SECONDS
from ..database import SessionLocal, get_db
from ..models import Campaign, ContentItem, GenerationRequest
from ..schemas import (
    ContentItemPayload,
    ContentItemResponse,
    GenerateContentRequest,
    GenerationStatusResponse,
    RegenerateDraftRequest,
)
from ..services.ai_router import has_configured_ai_provider
from ..services.draft_generator import build_content_title, generate_channel_draft_with_meta
from ..services.serializers import content_to_response, generation_to_response

router = APIRouter(prefix="/api/content", tags=["content"])


def _display_date() -> str:
    return datetime.now().strftime("%b %-d, %Y")


def _display_datetime() -> str:
    return datetime.now().strftime("%b %-d, %Y at %-I:%M %p")


def process_generation_request(request_id: str, session_factory=SessionLocal) -> None:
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

        # Keep existing content_id per (campaign_id, platform) so Library links stay intact
        existing_items = (
            db.query(ContentItem)
            .filter(ContentItem.campaign_id == campaign.campaign_id)
            .all()
        )
        existing_by_platform = {item.platform: item for item in existing_items}

        today_str = _display_date()
        now_dt_str = _display_datetime()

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
            title = build_content_title(campaign.campaign_name, campaign.product_name, channel)
            prev = existing_by_platform.get(channel)
            provider_note = f"Request {req.request_id} via {provider_name} ({model_name})"

            if prev:
                prev.request_id = req.request_id
                prev.title = title
                prev.campaign_name = campaign.campaign_name
                prev.date = today_str
                prev.submitted_at = None
                prev.scheduled_at = None
                prev.status = "Draft"
                prev.text = draft_text
                prev.generated_text = draft_text
                prev.variation_index = 0
                prev.is_edited = False
                prev.activity_history = [
                    *(prev.activity_history or []),
                    {
                        "id": f"act-{uuid.uuid4().hex[:8]}",
                        "actor": "MarketFlow AI",
                        "action": "Regenerated campaign draft",
                        "note": provider_note,
                        "createdAt": now_dt_str,
                    },
                ]
            else:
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
                    activity_history=[
                        {
                            "id": f"act-{uuid.uuid4().hex[:8]}",
                            "actor": "MarketFlow AI",
                            "action": "Generated draft",
                            "note": provider_note,
                            "createdAt": now_dt_str,
                        }
                    ],
                )
                db.add(new_item)

        req.status = "Completed"
        req.error_message = None
        db.commit()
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
    background_tasks.add_task(process_generation_request, new_req.request_id, session_factory)

    return generation_to_response(new_req, [], duplicate=False)


@router.get("/generation/{request_id}", response_model=GenerationStatusResponse)
def get_generation_status(request_id: str, db: Session = Depends(get_db)):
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


@router.get("", response_model=list[ContentItemResponse])
def list_content_items(db: Session = Depends(get_db)):
    """Lists all content items across campaigns ordered by most recently updated."""
    items = db.query(ContentItem).order_by(ContentItem.updated_at.desc()).all()
    return [content_to_response(item) for item in items]


@router.put("/{content_id}", response_model=ContentItemResponse)
def upsert_content_item(
    content_id: str,
    payload: ContentItemPayload,
    db: Session = Depends(get_db),
):
    """Updates or creates a content item (edits, approvals, scheduling) in PostgreSQL."""
    campaign = db.get(Campaign, payload.campaign_id)
    if not campaign:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Campaign '{payload.campaign_id}' was not found.",
        )

    existing = db.get(ContentItem, content_id)
    date_value = payload.date or _display_date()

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
        existing.status = payload.status
        existing.text = payload.text
        existing.generated_text = payload.generatedText
        existing.variation_index = payload.variationIndex
        existing.is_edited = payload.isEdited
        existing.reviewer_comments = list(payload.reviewerComments)
        existing.activity_history = list(payload.activityHistory)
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
            status=payload.status,
            text=payload.text,
            generated_text=payload.generatedText,
            variation_index=payload.variationIndex,
            is_edited=payload.isEdited,
            reviewer_comments=list(payload.reviewerComments),
            activity_history=list(payload.activityHistory),
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    return content_to_response(record)


@router.post("/{content_id}/regenerate", response_model=ContentItemResponse)
def regenerate_single_draft(
    content_id: str,
    payload: RegenerateDraftRequest | None = None,
    db: Session = Depends(get_db),
):
    """Generates an alternate copy variation for a single existing content item."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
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
        },
    ]

    db.commit()
    db.refresh(item)
    return content_to_response(item)


@router.delete("/{content_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_content_item(content_id: str, db: Session = Depends(get_db)):
    """Deletes a content item from PostgreSQL."""
    item = db.get(ContentItem, content_id)
    if not item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Content item '{content_id}' was not found.",
        )
    db.delete(item)
    db.commit()
    return None
