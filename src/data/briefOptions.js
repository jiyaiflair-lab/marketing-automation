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
  'Email',
  'Internal Announcement',
]

export const AUTO_PUBLISH_CHANNELS = ['LinkedIn', 'Email']

export function isAutoPublishChannel(platform) {
  return AUTO_PUBLISH_CHANNELS.includes(platform)
}

export const CONTENT_STATUSES = [
  'Draft',
  'Pending Approval',
  'Changes Requested',
  'Approved',
  'Scheduled',
  'Ready to Publish',
  'Published',
  'Failed',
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
  Email: null,
  'Internal Announcement': null,
}

export const EMPTY_BRIEF = {
  campaignName: '',
  productName: '',
  productDescription: '',
  targetAudience: '',
  objective: '',
  keyMessages: '',
  tone: [],
  channels: [],
  additionalInstructions: '',
  assignedApproverId: '',
  sheetSynced: false,
  lastSyncedAt: null,
}

/**
 * Normalizes a tone value (array or comma-separated string) into a clean string array.
 */
export function normalizeTones(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean)
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

/**
 * Formats one or more tones for display in metadata views.
 */
export function formatToneDisplay(value) {
  const list = normalizeTones(value)
  return list.length > 0 ? list.join(', ') : '—'
}
