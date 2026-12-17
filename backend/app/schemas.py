from typing import Literal
from pydantic import BaseModel, Field, field_validator

ALLOWED_CHANNELS = {"LinkedIn", "Instagram", "Internal Announcement"}
ALLOWED_TONES = {
    "Professional",
    "Friendly",
    "Persuasive",
    "Informative",
    "Creative",
    "Conversational",
}
GENERATION_STATUSES = Literal["Queued", "Processing", "Completed", "Failed"]


class CampaignPayload(BaseModel):
    campaign_id: str | None = None
    campaignName: str = Field(..., min_length=1, max_length=255)
    productName: str = Field(..., min_length=1, max_length=255)
    productDescription: str = Field(..., min_length=1)
    targetAudience: str = Field(..., min_length=1, max_length=500)
    objective: str = Field(..., min_length=1, max_length=120)
    keyMessages: str = ""
    tone: list[str] | str = Field(...)
    channels: list[str] = Field(..., min_length=1)
    additionalInstructions: str = ""
    sheetSynced: bool = True

    @field_validator("tone")
    @classmethod
    def validate_tone(cls, value: list[str] | str) -> list[str]:
        raw_items = value if isinstance(value, list) else str(value).split(",")
        cleaned: list[str] = []
        for item in raw_items:
            t = str(item).strip()
            if t in ALLOWED_TONES and t not in cleaned:
                cleaned.append(t)
        if not cleaned:
            raise ValueError("Select at least one supported tone.")
        return cleaned

    @field_validator("channels")
    @classmethod
    def validate_channels(cls, value: list[str]) -> list[str]:
        cleaned = [ch for ch in value if ch in ALLOWED_CHANNELS]
        if not cleaned:
            raise ValueError("Select at least one supported channel.")
        return cleaned


class CampaignResponse(BaseModel):
    campaign_id: str
    campaignName: str
    productName: str
    productDescription: str
    targetAudience: str
    objective: str
    keyMessages: str
    tone: list[str]
    channels: list[str]
    additionalInstructions: str
    sheetSynced: bool
    lastSyncedAt: str | None = None
    updatedAt: str


class ContentItemPayload(BaseModel):
    content_id: str | None = None
    campaign_id: str
    request_id: str | None = None
    title: str = Field(..., min_length=1, max_length=300)
    campaignName: str = Field(..., min_length=1, max_length=255)
    platform: str = Field(..., min_length=1, max_length=80)
    date: str = ""
    submittedAt: str | None = None
    scheduledAt: str | None = None
    googleEventId: str | None = None
    googleCalendarId: str | None = None
    status: str = "Draft"
    text: str = ""
    generatedText: str = ""
    variationIndex: int = 0
    isEdited: bool = False
    reviewerComments: list[dict] = Field(default_factory=list)
    activityHistory: list[dict] = Field(default_factory=list)


class ContentItemResponse(BaseModel):
    content_id: str
    campaign_id: str
    request_id: str | None = None
    title: str
    campaignName: str
    platform: str
    date: str
    submittedAt: str | None = None
    scheduledAt: str | None = None
    googleEventId: str | None = None
    googleCalendarId: str | None = None
    status: str
    text: str
    generatedText: str
    variationIndex: int
    isEdited: bool
    reviewerComments: list[dict]
    activityHistory: list[dict]
    updatedAt: str


class CampaignDetailResponse(BaseModel):
    campaign: CampaignResponse
    contents: list[ContentItemResponse]


class GenerateContentRequest(BaseModel):
    campaign_id: str = Field(..., min_length=1)
    channels: list[str] = Field(..., min_length=1)
    additional_instructions: str = ""
    idempotency_key: str = Field(..., min_length=8, max_length=128)

    @field_validator("channels")
    @classmethod
    def validate_channels(cls, value: list[str]) -> list[str]:
        cleaned = [ch for ch in value if ch in ALLOWED_CHANNELS]
        if not cleaned:
            raise ValueError("At least one valid channel is required.")
        return cleaned


class GenerationStatusResponse(BaseModel):
    request_id: str
    campaign_id: str
    status: GENERATION_STATUSES
    duplicate: bool = False
    error_message: str | None = None
    results: list[ContentItemResponse] = Field(default_factory=list)
    created_at: str
    updated_at: str


class RegenerateDraftRequest(BaseModel):
    additional_instructions: str | None = None


class ApprovalSummaryCounts(BaseModel):
    pendingApproval: int = 0
    approved: int = 0
    rejected: int = 0
    changesRequested: int = 0


class ApprovalQueueResponse(BaseModel):
    items: list[ContentItemResponse]
    campaigns: dict[str, CampaignResponse]
    counts: ApprovalSummaryCounts


class ApprovalReviewRequest(BaseModel):
    decision: Literal["approve", "reject", "request_changes", "save_copy"]
    text: str | None = None
    comment: str = ""
    actor: str = "Alex Rivera"


class ScheduleContentRequest(BaseModel):
    scheduledAt: str = Field(..., min_length=10, max_length=64)
    timeZone: str = "UTC"
    actor: str = "Maya Lin"


class CancelScheduleRequest(BaseModel):
    actor: str = "Maya Lin"


class GoogleCalendarStatusResponse(BaseModel):
    configured: bool
    connected: bool
    accountEmail: str | None = None
    selectedCalendarId: str = "primary"
    selectedCalendarName: str = "Primary Calendar"
    needsReconnect: bool = False


class GoogleCalendarAuthUrlResponse(BaseModel):
    authUrl: str


class GoogleCalendarListItem(BaseModel):
    id: str
    summary: str
    primary: bool = False
    timeZone: str | None = None


class GoogleCalendarSelectRequest(BaseModel):
    calendarId: str = Field(..., min_length=1)
    calendarName: str = ""


class GoogleCalendarEventItem(BaseModel):
    id: str
    title: str
    start: str
    end: str
    allDay: bool = False
    htmlLink: str | None = None
    description: str | None = None
    location: str | None = None
    calendarId: str
    managedContentId: str | None = None
