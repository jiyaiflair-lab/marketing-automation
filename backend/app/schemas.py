from typing import Literal
from pydantic import BaseModel, Field, field_validator

ALLOWED_CHANNELS = {"LinkedIn", "Instagram", "Internal Announcement", "Email"}
ALLOWED_TONES = {
    "Professional",
    "Friendly",
    "Persuasive",
    "Informative",
    "Creative",
    "Conversational",
}
GENERATION_STATUSES = Literal["Queued", "Processing", "Completed", "Failed"]
USER_ROLES = Literal["creator", "approver"]


class UserResponse(BaseModel):
    user_id: str
    name: str
    email: str
    role: USER_ROLES
    jobTitle: str = ""
    defaultApproverId: str | None = None
    defaultApproverName: str | None = None
    isActive: bool = True
    createdAt: str = ""


class ApproverSummaryResponse(BaseModel):
    user_id: str
    name: str
    email: str
    jobTitle: str = ""


class AuthSetupStatusResponse(BaseModel):
    needsSetup: bool
    userCount: int


class AuthBootstrapRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    jobTitle: str = Field(default="Marketing Lead", max_length=120)


class AuthLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class AuthTokenResponse(BaseModel):
    accessToken: str
    tokenType: str = "bearer"
    user: UserResponse


class CreateUserRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=255)
    password: str = Field(..., min_length=6, max_length=128)
    role: USER_ROLES = "creator"
    jobTitle: str = Field(default="", max_length=120)
    defaultApproverId: str | None = None


class UpdateUserRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    role: USER_ROLES | None = None
    jobTitle: str | None = Field(default=None, max_length=120)
    defaultApproverId: str | None = None
    isActive: bool | None = None
    password: str | None = Field(default=None, min_length=6, max_length=128)


class UpdateOwnProfileRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    jobTitle: str = Field(default="", max_length=120)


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
    assignedApproverId: str | None = None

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
    createdById: str | None = None
    createdByName: str | None = None
    assignedApproverId: str | None = None
    assignedApproverName: str | None = None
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
    scheduledTimeZone: str | None = None
    googleEventId: str | None = None
    googleCalendarId: str | None = None
    linkedinPostId: str | None = None
    linkedinPostUrl: str | None = None
    emailSubject: str | None = None
    emailTargetTags: list[str] = Field(default_factory=list)
    emailSentCount: int = 0
    emailFailedCount: int = 0
    publishedAt: str | None = None
    publishError: str | None = None
    imageUrl: str | None = None
    imagePrompt: str | None = None
    status: str = "Draft"
    text: str = ""
    generatedText: str = ""
    variationIndex: int = 0
    isEdited: bool = False
    reviewerComments: list[dict] = Field(default_factory=list)
    activityHistory: list[dict] = Field(default_factory=list)
    assignedApproverId: str | None = None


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
    scheduledTimeZone: str = "UTC"
    googleEventId: str | None = None
    googleCalendarId: str | None = None
    linkedinPostId: str | None = None
    linkedinPostUrl: str | None = None
    emailSubject: str | None = None
    emailTargetTags: list[str] = Field(default_factory=list)
    emailSentCount: int = 0
    emailFailedCount: int = 0
    publishedAt: str | None = None
    publishError: str | None = None
    imageUrl: str | None = None
    imagePrompt: str | None = None
    status: str
    text: str
    generatedText: str
    variationIndex: int
    isEdited: bool
    reviewerComments: list[dict]
    activityHistory: list[dict]
    createdById: str | None = None
    createdByName: str | None = None
    assignedApproverId: str | None = None
    assignedApproverName: str | None = None
    updatedAt: str


class CampaignDetailResponse(BaseModel):
    campaign: CampaignResponse
    contents: list[ContentItemResponse]


class GenerateContentRequest(BaseModel):
    campaign_id: str = Field(..., min_length=1)
    channels: list[str] = Field(..., min_length=1)
    additional_instructions: str = ""
    idempotency_key: str = Field(..., min_length=8, max_length=128)
    mode: Literal["append", "replace_draft"] = "append"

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


class MoveContentCampaignRequest(BaseModel):
    targetCampaignId: str | None = None
    newCampaignName: str | None = Field(default=None, max_length=255)
    updateTitlePrefix: bool = True


class GenerateImageRequest(BaseModel):
    prompt: str | None = Field(default=None, max_length=1500)
    style: str = Field(default="", max_length=120)
    aspectRatio: Literal["landscape", "square", "portrait"] | None = None


class UploadImageRequest(BaseModel):
    imageData: str = Field(..., min_length=10)
    filename: str = Field(default="custom-image.png", max_length=255)


class ImageConfigStatusResponse(BaseModel):
    configured: bool
    model: str
    mode: str


class ApprovalSummaryCounts(BaseModel):
    pendingApproval: int = 0
    approved: int = 0
    rejected: int = 0
    changesRequested: int = 0
    assignedToMe: int = 0
    unassigned: int = 0


class ApprovalQueueResponse(BaseModel):
    items: list[ContentItemResponse]
    campaigns: dict[str, CampaignResponse]
    counts: ApprovalSummaryCounts


class ApprovalReviewRequest(BaseModel):
    decision: Literal["approve", "reject", "request_changes", "save_copy"]
    text: str | None = None
    comment: str = ""
    actor: str = "Alex Rivera"


class ReassignApproverRequest(BaseModel):
    approverId: str | None = None


class ScheduleContentRequest(BaseModel):
    scheduledAt: str = Field(..., min_length=10, max_length=64)
    timeZone: str = "UTC"
    actor: str = "Maya Lin"


class CancelScheduleRequest(BaseModel):
    actor: str = "Maya Lin"


class MarkPublishedRequest(BaseModel):
    postUrl: str | None = Field(default=None, max_length=500)
    note: str | None = Field(default=None, max_length=500)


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


class LinkedInStatusResponse(BaseModel):
    configured: bool
    connected: bool
    memberName: str | None = None
    memberEmail: str | None = None
    profilePicture: str | None = None
    tokenExpiresAt: str | None = None
    daysUntilExpiry: int | None = None
    expiringSoon: bool = False
    needsReconnect: bool = False


class LinkedInAuthUrlResponse(BaseModel):
    authUrl: str


class LinkedInPublishDueResponse(BaseModel):
    publishedCount: int = 0
    failedCount: int = 0
    processedIds: list[str] = Field(default_factory=list)


class AuditLogEntryResponse(BaseModel):
    id: str
    content_id: str
    title: str
    campaign_id: str
    campaignName: str
    platform: str
    currentStatus: str
    actor: str
    action: str
    category: Literal["approval", "publishing", "scheduling", "generation", "other"]
    note: str = ""
    createdAt: str = ""
    timestamp: str | None = None
    linkedinPostUrl: str | None = None
    publishError: str | None = None


class AuditLogSummaryResponse(BaseModel):
    total: int = 0
    approvals: int = 0
    publishes: int = 0
    failures: int = 0
    scheduling: int = 0


class AuditLogResponse(BaseModel):
    entries: list[AuditLogEntryResponse] = Field(default_factory=list)
    summary: AuditLogSummaryResponse = Field(default_factory=AuditLogSummaryResponse)


class NotificationSettingsResponse(BaseModel):
    configured: bool = False
    enabled: bool = True
    events: dict[str, bool] = Field(default_factory=dict)
    updatedAt: str | None = None


class NotificationSettingsUpdateRequest(BaseModel):
    enabled: bool = True
    events: dict[str, bool] = Field(default_factory=dict)


class InAppNotificationResponse(BaseModel):
    id: str
    event: str
    severity: str = "info"
    title: str
    description: str = ""
    actionUrl: str = "/library"
    unread: bool = True
    createdAt: str = ""


class InAppNotificationListResponse(BaseModel):
    items: list[InAppNotificationResponse] = Field(default_factory=list)
    unreadCount: int = 0


class GmailStatusResponse(BaseModel):
    configured: bool
    connected: bool
    accountEmail: str | None = None
    senderName: str | None = None
    profilePicture: str | None = None
    needsReconnect: bool = False


class GmailAuthUrlResponse(BaseModel):
    authUrl: str


class GmailTestSendRequest(BaseModel):
    toEmail: str = Field(..., min_length=3, max_length=255)
    subject: str = Field(default="ContentHub — Gmail test", min_length=1, max_length=300)
    body: str = Field(
        default="Hello {{name}},\n\nThis is a test email sent from ContentHub via Gmail.",
        min_length=1,
    )


class GmailSendDueResponse(BaseModel):
    publishedCount: int = 0
    failedCount: int = 0
    processedIds: list[str] = Field(default_factory=list)


class EmailContactPayload(BaseModel):
    email: str = Field(..., min_length=3, max_length=255)
    name: str = Field(default="", max_length=160)
    company: str = Field(default="", max_length=200)
    tags: list[str] = Field(default_factory=list)
    subscribed: bool = True


class EmailContactUpdateRequest(BaseModel):
    name: str | None = Field(default=None, max_length=160)
    company: str | None = Field(default=None, max_length=200)
    tags: list[str] | None = None
    subscribed: bool | None = None


class EmailContactResponse(BaseModel):
    contact_id: str
    email: str
    name: str = ""
    company: str = ""
    tags: list[str] = Field(default_factory=list)
    subscribed: bool = True
    unsubscribedAt: str | None = None
    createdAt: str = ""


class EmailContactsImportRequest(BaseModel):
    csvText: str = Field(..., min_length=1)
    defaultTags: list[str] = Field(default_factory=list)


class EmailContactsImportResponse(BaseModel):
    added: int = 0
    updated: int = 0
    skipped: int = 0
    errors: list[str] = Field(default_factory=list)


class EmailSendRecordResponse(BaseModel):
    send_id: str
    content_id: str
    contact_id: str
    recipientEmail: str
    recipientName: str = ""
    status: str
    providerMessageId: str | None = None
    error: str | None = None
    sentAt: str | None = None


class SendEmailCampaignRequest(BaseModel):
    subject: str | None = Field(default=None, max_length=300)
    targetTags: list[str] | None = None


class IdeationSourceStatusItem(BaseModel):
    id: str
    label: str
    configured: bool
    requiresKey: bool = True
    envKey: str | None = None


class IdeationContext(BaseModel):
    niche: str = Field(default="", max_length=300)
    audience: str = Field(default="", max_length=300)
    objective: str = Field(default="", max_length=120)
    channels: list[str] = Field(default_factory=list)
    region: str = Field(default="US", max_length=8)


class IdeationSimilarPost(BaseModel):
    contentId: str = ""
    title: str
    platform: str = ""
    status: str = ""
    score: float = 0.0


class IdeationIdea(BaseModel):
    id: str = ""
    title: str
    channel: str = "LinkedIn"
    hook: str = ""
    angle: str = ""
    whyTrending: str = ""
    format: str = ""
    cta: str = ""
    sourceUrls: list[str] = Field(default_factory=list)
    similarPost: IdeationSimilarPost | None = None


class IdeationSourceItem(BaseModel):
    title: str
    url: str
    source: str
    snippet: str = ""
    publishedAt: str | None = None


class IdeationMessageResponse(BaseModel):
    message_id: str
    session_id: str
    role: Literal["user", "assistant"]
    content: str
    ideas: list[IdeationIdea] = Field(default_factory=list)
    sources: list[IdeationSourceItem] = Field(default_factory=list)
    provider: str | None = None
    createdAt: str = ""


class IdeationSessionSummaryResponse(BaseModel):
    session_id: str
    title: str
    context: IdeationContext = Field(default_factory=IdeationContext)
    messageCount: int = 0
    createdAt: str = ""
    updatedAt: str = ""


class IdeationSessionDetailResponse(BaseModel):
    session: IdeationSessionSummaryResponse
    messages: list[IdeationMessageResponse] = Field(default_factory=list)


class CreateIdeationSessionRequest(BaseModel):
    title: str | None = Field(default=None, max_length=200)
    context: IdeationContext = Field(default_factory=IdeationContext)


class IdeationChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    context: IdeationContext | None = None
    fetchTrends: bool = True
    useBrandRag: bool = True


class IdeationChatResponse(BaseModel):
    session: IdeationSessionSummaryResponse
    userMessage: IdeationMessageResponse
    assistantMessage: IdeationMessageResponse


class IdeationIdeaToCampaignRequest(BaseModel):
    idea: IdeationIdea
    context: IdeationContext = Field(default_factory=IdeationContext)


class BrandDocumentCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    filename: str = Field(default="", max_length=255)
    contentText: str = Field(..., min_length=10, max_length=200000)


class BrandDocumentPdfUploadRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    filename: str = Field(default="document.pdf", max_length=255)
    pdfData: str = Field(..., min_length=10)


class BrandDocumentResponse(BaseModel):
    doc_id: str
    title: str
    filename: str = ""
    chunkCount: int = 0
    uploadedByName: str | None = None
    createdAt: str = ""


class RagReindexResponse(BaseModel):
    campaigns: int = 0
    posts: int = 0
    docs: int = 0
    chunks: int = 0
    indexHost: str = ""


class UserMemoryCreateRequest(BaseModel):
    fact: str = Field(..., min_length=3, max_length=400)


class UserMemoryResponse(BaseModel):
    memory_id: str
    fact: str
    source: str = "manual"
    createdAt: str = ""
