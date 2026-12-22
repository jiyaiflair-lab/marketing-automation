import {
  deleteContentOnBackend,
  fetchAllContentsFromBackend,
  fetchCampaignsFromBackend,
  upsertContentOnBackend,
} from './apiClient.js'
import { buildContentTitle } from './draftGenerator.js'
import { formatDisplayDate, formatDisplayDateTime } from './dateUtils.js'

const CAMPAIGNS_KEY = 'marketflow_campaigns_v1'
const CONTENTS_KEY = 'marketflow_contents_v1'
const ACTIVE_CAMPAIGN_KEY = 'marketflow_active_campaign_v1'
const SCHEMA_VERSION_KEY = 'marketflow_schema_v3'

export const STORE_UPDATED_EVENT = 'marketflow:store-updated'

export function createId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function createActivity(actor, action, note = '') {
  const now = new Date()
  return {
    id: createId('act'),
    actor,
    action,
    note,
    createdAt: formatDisplayDateTime(now),
    timestamp: now.toISOString(),
  }
}

function normalizeContentItem(item) {
  return {
    ...item,
    submittedAt: item.submittedAt ?? null,
    scheduledAt: item.scheduledAt ?? null,
    emailTargetTags: Array.isArray(item.emailTargetTags) ? item.emailTargetTags : [],
    emailSentCount: Number(item.emailSentCount || 0),
    emailFailedCount: Number(item.emailFailedCount || 0),
    reviewerComments: Array.isArray(item.reviewerComments) ? item.reviewerComments : [],
    activityHistory: Array.isArray(item.activityHistory) ? item.activityHistory : [],
  }
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return null
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function writeStorage(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value))
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(STORE_UPDATED_EVENT))
  }
}

function ensureInitialized() {
  if (typeof window === 'undefined') return

  if (window.localStorage.getItem(CAMPAIGNS_KEY) === null) {
    window.localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify([]))
  }
  if (window.localStorage.getItem(CONTENTS_KEY) === null) {
    window.localStorage.setItem(CONTENTS_KEY, JSON.stringify([]))
    window.localStorage.setItem(SCHEMA_VERSION_KEY, '3')
    return
  }

  // Strip any legacy seeded demo items while preserving real user/DB data
  if (window.localStorage.getItem(SCHEMA_VERSION_KEY) !== '3') {
    const existingCampaigns = readStorage(CAMPAIGNS_KEY, []) || []
    const realCampaigns = existingCampaigns.filter(
      (c) => !String(c.campaign_id || '').startsWith('cmp-seed-')
    )
    window.localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(realCampaigns))

    const existingContents = readStorage(CONTENTS_KEY, []) || []
    const realContents = existingContents
      .filter((item) => !String(item.content_id || '').startsWith('cnt-seed-'))
      .map(normalizeContentItem)
    window.localStorage.setItem(CONTENTS_KEY, JSON.stringify(realContents))

    const activeId = window.localStorage.getItem(ACTIVE_CAMPAIGN_KEY)
    if (activeId && activeId.startsWith('cmp-seed-')) {
      window.localStorage.removeItem(ACTIVE_CAMPAIGN_KEY)
    }

    window.localStorage.setItem(SCHEMA_VERSION_KEY, '3')
  }
}

export function getCampaigns() {
  ensureInitialized()
  const list = readStorage(CAMPAIGNS_KEY, []) || []
  return list.map((c) => ({
    ...c,
    sheetSynced: Boolean(c.sheetSynced),
  }))
}

export function getCampaignById(campaignId) {
  if (!campaignId) return null
  return getCampaigns().find((c) => c.campaign_id === campaignId) || null
}

export function saveCampaign(brief) {
  const campaigns = getCampaigns()
  const campaignId = brief.campaign_id || createId('cmp')
  const record = {
    ...brief,
    campaign_id: campaignId,
    sheetSynced: Boolean(brief.sheetSynced),
    lastSyncedAt: brief.lastSyncedAt || null,
    updatedAt: new Date().toISOString(),
  }

  const index = campaigns.findIndex((c) => c.campaign_id === campaignId)
  const next =
    index >= 0
      ? campaigns.map((c) => (c.campaign_id === campaignId ? record : c))
      : [record, ...campaigns]

  writeStorage(CAMPAIGNS_KEY, next)
  return record
}

/**
 * Marks a campaign brief as submitted to the Google Sheet n8n workflow.
 */
export function markCampaignSubmitted(brief) {
  return saveCampaign({
    ...brief,
    sheetSynced: true,
    lastSyncedAt: new Date().toISOString(),
  })
}

export function getContents() {
  ensureInitialized()
  const list = readStorage(CONTENTS_KEY, []) || []
  return list.map(normalizeContentItem)
}

export function getContentById(contentId) {
  if (!contentId) return null
  return getContents().find((item) => item.content_id === contentId) || null
}

export function getContentsByCampaignId(campaignId) {
  if (!campaignId) return []
  return getContents().filter((item) => item.campaign_id === campaignId)
}

export function upsertContent(contentItem, { syncBackend = true } = {}) {
  const contents = getContents()
  const contentId = contentItem.content_id || createId('cnt')
  const record = normalizeContentItem({
    ...contentItem,
    content_id: contentId,
    date: contentItem.date || formatDisplayDate(),
    updatedAt: contentItem.updatedAt || new Date().toISOString(),
  })

  const index = contents.findIndex((item) => item.content_id === contentId)
  const next =
    index >= 0
      ? contents.map((item) => (item.content_id === contentId ? record : item))
      : [record, ...contents]

  writeStorage(CONTENTS_KEY, next)

  if (syncBackend && typeof window !== 'undefined' && typeof fetch === 'function') {
    upsertContentOnBackend(record).catch(() => {})
  }

  return record
}

/**
 * Merges backend-persisted campaign and content items into the local reactive cache.
 */
export function syncGeneratedDraftsToCache(results = []) {
  if (!Array.isArray(results) || results.length === 0) return []
  const contents = getContents()
  const incomingById = new Map(results.map((r) => [r.content_id, normalizeContentItem(r)]))

  const merged = contents.map((existing) =>
    incomingById.has(existing.content_id) ? incomingById.get(existing.content_id) : existing
  )
  results.forEach((item) => {
    if (!contents.some((c) => c.content_id === item.content_id)) {
      merged.unshift(normalizeContentItem(item))
    }
  })

  writeStorage(CONTENTS_KEY, merged)
  return results.map(normalizeContentItem)
}

/**
 * Hydrates campaigns and content items from PostgreSQL via FastAPI.
 */
export async function hydrateStoreFromBackend() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  try {
    const [campaigns, contents] = await Promise.all([
      fetchCampaignsFromBackend(),
      fetchAllContentsFromBackend(),
    ])
    if (Array.isArray(campaigns)) {
      writeStorage(CAMPAIGNS_KEY, campaigns)
    }
    if (Array.isArray(contents)) {
      writeStorage(CONTENTS_KEY, contents.map(normalizeContentItem))
    }
  } catch {
    // Keep existing local cache if backend is temporarily unreachable
  }
}

/**
 * Syncs brief-level draft entries when saving a campaign brief as a draft.
 */
export function saveBriefAsDrafts(brief, existingDrafts = []) {
  const savedCampaign = saveCampaign({
    ...brief,
    campaignName: brief.campaignName?.trim() || 'Untitled Campaign',
  })

  const channels = savedCampaign.channels?.length ? savedCampaign.channels : []
  const savedDrafts = []

  channels.forEach((channel) => {
    const existing = existingDrafts.find((d) => d.platform === channel)
    const draftRecord = upsertContent({
      content_id: existing?.content_id || createId('cnt'),
      campaign_id: savedCampaign.campaign_id,
      title: buildContentTitle(savedCampaign, channel),
      campaignName: savedCampaign.campaignName,
      platform: channel,
      date: formatDisplayDate(),
      submittedAt: existing?.submittedAt ?? null,
      scheduledAt: existing?.scheduledAt ?? null,
      status: existing?.status || 'Draft',
      text:
        existing?.text ??
        `[Draft Brief] ${savedCampaign.campaignName}${
          savedCampaign.productName ? ` — ${savedCampaign.productName}` : ''
        }\n\n${savedCampaign.productDescription || 'Draft saved from Campaign Brief.'}`.trim(),
      generatedText: existing?.generatedText ?? '',
      variationIndex: existing?.variationIndex ?? 0,
      isEdited: existing?.isEdited ?? false,
      reviewerComments: existing?.reviewerComments ?? [],
      activityHistory: existing?.activityHistory?.length
        ? existing.activityHistory
        : [createActivity('Maya Lin', 'Saved draft brief')],
    })
    savedDrafts.push(draftRecord)
  })

  return { campaign: savedCampaign, drafts: savedDrafts }
}

/**
 * Persists newly generated channel drafts for a campaign, preserving existing content_ids by platform.
 */
export function saveGeneratedCampaignDrafts(brief, generatedItems) {
  const savedCampaign = saveCampaign(brief)
  const existingForCampaign = getContentsByCampaignId(savedCampaign.campaign_id)
  const existingByPlatform = new Map(existingForCampaign.map((item) => [item.platform, item]))

  const savedDrafts = generatedItems.map(({ platform, text, variationIndex }) => {
    const prev = existingByPlatform.get(platform)
    return upsertContent({
      content_id: prev?.content_id || createId('cnt'),
      campaign_id: savedCampaign.campaign_id,
      title: buildContentTitle(savedCampaign, platform),
      campaignName: savedCampaign.campaignName,
      platform,
      date: formatDisplayDate(),
      submittedAt: null,
      scheduledAt: null,
      status: 'Draft',
      text,
      generatedText: text,
      variationIndex: variationIndex ?? 0,
      isEdited: false,
      reviewerComments: prev?.reviewerComments ?? [],
      activityHistory: [
        ...(prev?.activityHistory ?? []),
        createActivity('Maya Lin', prev ? 'Regenerated campaign draft' : 'Generated draft'),
      ],
    })
  })

  return { campaign: savedCampaign, drafts: savedDrafts }
}

/**
 * Submits or resubmits a draft for approval (Draft / Changes Requested -> Pending Approval).
 */
export function submitContentForApproval(draft, actor = 'Maya Lin', { syncBackend = true } = {}) {
  const isResubmit = draft.status === 'Changes Requested'
  const today = formatDisplayDate()
  return upsertContent(
    {
      ...draft,
      date: today,
      submittedAt: today,
      scheduledAt: null,
      status: 'Pending Approval',
      activityHistory: [
        ...(draft.activityHistory || []),
        createActivity(
          actor,
          isResubmit ? 'Resubmitted for approval' : 'Submitted for approval'
        ),
      ],
    },
    { syncBackend }
  )
}

/**
 * Approves a pending item in the Approval Queue.
 */
export function approveContent(contentId, { text, comment = '', actor = 'Alex Rivera' } = {}) {
  const existing = getContentById(contentId)
  if (!existing) return null

  const trimmedComment = comment.trim()
  const updatedText = typeof text === 'string' ? text : existing.text
  const textEdited = updatedText !== existing.text

  const nextComments = trimmedComment
    ? [
        ...existing.reviewerComments,
        {
          id: createId('cmt'),
          author: actor,
          action: 'Approved',
          text: trimmedComment,
          createdAt: formatDisplayDateTime(new Date()),
        },
      ]
    : existing.reviewerComments

  const nextHistory = [...existing.activityHistory]
  if (textEdited) {
    nextHistory.push(createActivity(actor, 'Edited copy during review'))
  }
  nextHistory.push(createActivity(actor, 'Approved', trimmedComment))

  return upsertContent({
    ...existing,
    text: updatedText,
    isEdited: updatedText !== (existing.generatedText ?? ''),
    status: 'Approved',
    reviewerComments: nextComments,
    activityHistory: nextHistory,
  })
}

/**
 * Rejects a pending item with a required reason.
 */
export function rejectContent(contentId, { text, reason, actor = 'Alex Rivera' }) {
  const existing = getContentById(contentId)
  if (!existing) return null

  const trimmedReason = reason.trim()
  const updatedText = typeof text === 'string' ? text : existing.text
  const textEdited = updatedText !== existing.text

  const nextHistory = [...existing.activityHistory]
  if (textEdited) {
    nextHistory.push(createActivity(actor, 'Edited copy during review'))
  }
  nextHistory.push(createActivity(actor, 'Rejected', trimmedReason))

  return upsertContent({
    ...existing,
    text: updatedText,
    isEdited: updatedText !== (existing.generatedText ?? ''),
    status: 'Rejected',
    reviewerComments: [
      ...existing.reviewerComments,
      {
        id: createId('cmt'),
        author: actor,
        action: 'Rejected',
        text: trimmedReason,
        createdAt: formatDisplayDateTime(new Date()),
      },
    ],
    activityHistory: nextHistory,
  })
}

/**
 * Requests changes on a pending item with a required reviewer comment.
 */
export function requestContentChanges(contentId, { text, comment, actor = 'Alex Rivera' }) {
  const existing = getContentById(contentId)
  if (!existing) return null

  const trimmedComment = comment.trim()
  const updatedText = typeof text === 'string' ? text : existing.text
  const textEdited = updatedText !== existing.text

  const nextHistory = [...existing.activityHistory]
  if (textEdited) {
    nextHistory.push(createActivity(actor, 'Edited copy during review'))
  }
  nextHistory.push(createActivity(actor, 'Requested changes', trimmedComment))

  return upsertContent({
    ...existing,
    text: updatedText,
    isEdited: updatedText !== (existing.generatedText ?? ''),
    status: 'Changes Requested',
    reviewerComments: [
      ...existing.reviewerComments,
      {
        id: createId('cmt'),
        author: actor,
        action: 'Changes Requested',
        text: trimmedComment,
        createdAt: formatDisplayDateTime(new Date()),
      },
    ],
    activityHistory: nextHistory,
  })
}

/**
 * Saves copy tweaks made in the Approval Queue Review Panel without changing status.
 */
export function saveReviewCopyEdit(contentId, text, actor = 'Alex Rivera') {
  const existing = getContentById(contentId)
  if (!existing) return null

  return upsertContent({
    ...existing,
    text,
    isEdited: text !== (existing.generatedText ?? ''),
    activityHistory: [
      ...existing.activityHistory,
      createActivity(actor, 'Updated copy in review'),
    ],
  })
}

/**
 * Schedules or reschedules an item at a future datetime string ('YYYY-MM-DDTHH:mm').
 */
export function scheduleContent(contentId, scheduledAt, actor = 'Maya Lin') {
  const existing = getContentById(contentId)
  if (!existing) return null

  const isReschedule = existing.status === 'Scheduled' && Boolean(existing.scheduledAt)
  const label = formatDisplayDateTime(scheduledAt)

  return upsertContent({
    ...existing,
    status: 'Scheduled',
    scheduledAt,
    date: formatDisplayDate(new Date(scheduledAt)),
    activityHistory: [
      ...existing.activityHistory,
      createActivity(
        actor,
        isReschedule ? 'Rescheduled' : 'Scheduled',
        `${isReschedule ? 'Rescheduled to' : 'Scheduled for'} ${label}`
      ),
    ],
  })
}

/**
 * Cancels scheduling on a Scheduled item, returning it to Approved.
 */
export function cancelContentSchedule(contentId, actor = 'Maya Lin') {
  const existing = getContentById(contentId)
  if (!existing) return null

  return upsertContent({
    ...existing,
    status: 'Approved',
    scheduledAt: null,
    date: formatDisplayDate(),
    activityHistory: [
      ...existing.activityHistory,
      createActivity(actor, 'Schedule cancelled', 'Returned to Approved'),
    ],
  })
}

/**
 * Reverts an Approved or Scheduled item back to Draft and clears its schedule before editing.
 */
export function revertToDraftForEdit(contentId, actor = 'Maya Lin') {
  const existing = getContentById(contentId)
  if (!existing) return null

  const previousStatus = existing.status
  return upsertContent({
    ...existing,
    status: 'Draft',
    scheduledAt: null,
    date: formatDisplayDate(),
    activityHistory: [
      ...existing.activityHistory,
      createActivity(
        actor,
        'Returned to Draft for editing',
        `Previous status: ${previousStatus}`
      ),
    ],
  })
}

export function deleteContent(contentId, { syncBackend = true } = {}) {
  const contents = getContents()
  const next = contents.filter((item) => item.content_id !== contentId)
  writeStorage(CONTENTS_KEY, next)

  if (syncBackend && typeof window !== 'undefined' && typeof fetch === 'function') {
    deleteContentOnBackend(contentId).catch(() => {})
  }

  return next
}

export function getActiveCampaignId() {
  if (typeof window === 'undefined') return null
  return window.localStorage.getItem(ACTIVE_CAMPAIGN_KEY)
}

export function setActiveCampaignId(campaignId) {
  if (typeof window === 'undefined') return
  if (campaignId) {
    window.localStorage.setItem(ACTIVE_CAMPAIGN_KEY, campaignId)
  } else {
    window.localStorage.removeItem(ACTIVE_CAMPAIGN_KEY)
  }
}
