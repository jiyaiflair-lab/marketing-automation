from ..models import Campaign, ContentItem, GenerationRequest
from ..schemas import CampaignResponse, ContentItemResponse, GenerationStatusResponse


def _parse_tones(raw: str | list[str] | None) -> list[str]:
    if isinstance(raw, list):
        return [str(t).strip() for t in raw if str(t).strip()]
    if isinstance(raw, str):
        return [t.strip() for t in raw.split(",") if t.strip()]
    return []


def campaign_to_response(model: Campaign) -> CampaignResponse:
    return CampaignResponse(
        campaign_id=model.campaign_id,
        campaignName=model.campaign_name,
        productName=model.product_name,
        productDescription=model.product_description,
        targetAudience=model.target_audience,
        objective=model.objective,
        keyMessages=model.key_messages,
        tone=_parse_tones(model.tone),
        channels=list(model.channels or []),
        additionalInstructions=model.additional_instructions,
        sheetSynced=bool(model.sheet_synced),
        lastSyncedAt=model.last_synced_at,
        updatedAt=model.updated_at.isoformat() if model.updated_at else "",
    )


def content_to_response(model: ContentItem) -> ContentItemResponse:
    return ContentItemResponse(
        content_id=model.content_id,
        campaign_id=model.campaign_id,
        request_id=model.request_id,
        title=model.title,
        campaignName=model.campaign_name,
        platform=model.platform,
        date=model.date,
        submittedAt=model.submitted_at,
        scheduledAt=model.scheduled_at,
        googleEventId=model.google_event_id,
        googleCalendarId=model.google_calendar_id,
        status=model.status,
        text=model.text,
        generatedText=model.generated_text,
        variationIndex=model.variation_index,
        isEdited=bool(model.is_edited),
        reviewerComments=list(model.reviewer_comments or []),
        activityHistory=list(model.activity_history or []),
        updatedAt=model.updated_at.isoformat() if model.updated_at else "",
    )


def generation_to_response(
    model: GenerationRequest,
    results: list[ContentItem],
    duplicate: bool = False,
) -> GenerationStatusResponse:
    return GenerationStatusResponse(
        request_id=model.request_id,
        campaign_id=model.campaign_id,
        status=model.status,  # type: ignore[arg-type]
        duplicate=duplicate,
        error_message=model.error_message,
        results=[content_to_response(item) for item in results],
        created_at=model.created_at.isoformat() if model.created_at else "",
        updated_at=model.updated_at.isoformat() if model.updated_at else "",
    )
