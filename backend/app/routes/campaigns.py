from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Campaign, ContentItem, User
from ..schemas import CampaignDetailResponse, CampaignPayload, CampaignResponse
from ..services.auth import get_current_user, resolve_approver
from ..services.pinecone_rag import safe_index_campaign_async
from ..services.serializers import campaign_to_response, content_to_response

router = APIRouter(prefix="/api/campaigns", tags=["campaigns"])


@router.post("", response_model=CampaignResponse, status_code=status.HTTP_200_OK)
def save_or_submit_campaign(
    payload: CampaignPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates or updates a campaign brief in PostgreSQL."""
    campaign_id = payload.campaign_id or f"cmp-{uuid.uuid4().hex[:8]}"
    existing = db.get(Campaign, campaign_id)

    synced_at = datetime.now(timezone.utc).isoformat() if payload.sheetSynced else None
    assigned_id, assigned_name = resolve_approver(db, payload.assignedApproverId)

    if existing:
        existing.campaign_name = payload.campaignName.strip()
        existing.product_name = payload.productName.strip()
        existing.product_description = payload.productDescription.strip()
        existing.target_audience = payload.targetAudience.strip()
        existing.objective = payload.objective
        existing.key_messages = payload.keyMessages.strip()
        existing.tone = ", ".join(payload.tone)
        existing.channels = list(payload.channels)
        existing.additional_instructions = payload.additionalInstructions.strip()
        existing.sheet_synced = bool(payload.sheetSynced)
        existing.assigned_approver_id = assigned_id
        existing.assigned_approver_name = assigned_name
        if synced_at:
            existing.last_synced_at = synced_at
        db.query(ContentItem).filter(
            ContentItem.campaign_id == campaign_id,
            ContentItem.status.in_(("Draft", "Changes Requested", "Rejected")),
        ).update(
            {
                "assigned_approver_id": assigned_id,
                "assigned_approver_name": assigned_name,
            },
            synchronize_session=False,
        )
        record = existing
    else:
        record = Campaign(
            campaign_id=campaign_id,
            campaign_name=payload.campaignName.strip(),
            product_name=payload.productName.strip(),
            product_description=payload.productDescription.strip(),
            target_audience=payload.targetAudience.strip(),
            objective=payload.objective,
            key_messages=payload.keyMessages.strip(),
            tone=", ".join(payload.tone),
            channels=list(payload.channels),
            additional_instructions=payload.additionalInstructions.strip(),
            sheet_synced=bool(payload.sheetSynced),
            last_synced_at=synced_at,
            created_by_id=current_user.user_id,
            created_by_name=current_user.name,
            assigned_approver_id=assigned_id,
            assigned_approver_name=assigned_name,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    safe_index_campaign_async(record)
    return campaign_to_response(record)


@router.get("", response_model=list[CampaignResponse])
def list_campaigns(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns all saved campaigns ordered by most recently updated."""
    rows = db.query(Campaign).order_by(Campaign.updated_at.desc()).all()
    return [campaign_to_response(row) for row in rows]


@router.get("/{campaign_id}", response_model=CampaignDetailResponse)
def get_campaign_detail(
    campaign_id: str,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns a campaign brief and all content items linked to it."""
    campaign = db.get(Campaign, campaign_id)
    if not campaign:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Campaign '{campaign_id}' was not found.",
        )

    contents = (
        db.query(ContentItem)
        .filter(ContentItem.campaign_id == campaign_id)
        .order_by(ContentItem.updated_at.desc())
        .all()
    )
    return CampaignDetailResponse(
        campaign=campaign_to_response(campaign),
        contents=[content_to_response(item) for item in contents],
    )
