export const OBJECTIVES = [
  'Brand Awareness',
  'Lead Generation',
  'Product Promotion',
  'Customer Engagement',
  'Event Promotion',
  'Product Launch',
]

export const TONES = [
  'Professional',
  'Friendly',
  'Persuasive',
  'Informative',
  'Creative',
  'Conversational',
]

export const CHANNELS = [
  'LinkedIn',
  'Instagram',
  'Internal Announcement',
]

export const CONTENT_STATUSES = [
  'Draft',
  'Pending Approval',
  'Changes Requested',
  'Approved',
  'Scheduled',
  'Published',
  'Rejected',
]

export const APPROVAL_QUEUE_STATUSES = [
  'Pending Approval',
  'Changes Requested',
  'Approved',
  'Rejected',
]

export const PLATFORM_CHAR_GUIDANCE = {
  LinkedIn: 3000,
  Instagram: 2200,
  'Internal Announcement': null,
}

export const EMPTY_BRIEF = {
  campaignName: '',
  productName: '',
  productDescription: '',
  targetAudience: '',
  objective: '',
  keyMessages: '',
  tone: '',
  channels: [],
  additionalInstructions: '',
  sheetSynced: false,
  lastSyncedAt: null,
}
