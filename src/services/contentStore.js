import {
  deleteContentOnBackend,
  fetchAllContentsFromBackend,
  fetchCampaignsFromBackend,
  upsertContentOnBackend,
} from './apiClient.js'
import { buildContentTitle } from './draftGenerator.js'
import {
  buildRelativeFutureDateTime,
  formatDisplayDate,
  formatDisplayDateTime,
} from './dateUtils.js'

const CAMPAIGNS_KEY = 'marketflow_campaigns_v1'
const CONTENTS_KEY = 'marketflow_contents_v1'
const ACTIVE_CAMPAIGN_KEY = 'marketflow_active_campaign_v1'
const SCHEMA_VERSION_KEY = 'marketflow_schema_v2'

export const STORE_UPDATED_EVENT = 'marketflow:store-updated'

export function createId(prefix) {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function createActivity(actor, action, note = '') {
  return {
    id: createId('act'),
    actor,
    action,
    note,
    createdAt: formatDisplayDateTime(new Date()),
  }
}

function getSeedCampaigns() {
  return [
    {
      campaign_id: 'cmp-seed-01',
      campaignName: 'Q1 Platform Release',
      productName: 'MarketFlow Studio 2.0',
      productDescription:
        'Unified campaign planning, multi-channel drafting, and automated approval routing for lean marketing teams.',
      targetAudience: 'B2B SaaS marketing leads and content strategists',
      objective: 'Product Launch',
      keyMessages:
        'Cut campaign turnaround time in half\nKeep brand voice consistent across every channel',
      tone: 'Professional',
      channels: ['LinkedIn', 'Instagram', 'Internal Announcement'],
      additionalInstructions: 'Highlight faster team approvals.',
      sheetSynced: true,
      lastSyncedAt: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-10T09:00:00.000Z',
    },
    {
      campaign_id: 'cmp-seed-02',
      campaignName: 'Winter Demand Gen',
      productName: 'Workflow Playbooks',
      productDescription:
        'Ready-to-use templates that help growth teams ship high-converting social and newsletter campaigns.',
      targetAudience: 'Growth marketers and demand generation managers',
      objective: 'Lead Generation',
      keyMessages: 'Proven campaign templates\nLaunch in minutes instead of days',
      tone: 'Persuasive',
      channels: ['LinkedIn', 'Instagram'],
      additionalInstructions: '',
      sheetSynced: true,
      lastSyncedAt: '2026-12-12T14:30:00.000Z',
      updatedAt: '2026-12-12T14:30:00.000Z',
    },
    {
      campaign_id: 'cmp-seed-03',
      campaignName: 'Customer Summit 2026',
      productName: 'MarketFlow Live Summit',
      productDescription:
        'Annual virtual gathering featuring live campaign tear-downs, benchmark reports, and product roadmap previews.',
      targetAudience: 'Existing customers and community members',
      objective: 'Event Promotion',
      keyMessages: 'Live sessions with marketing leaders\nEarly-bird seat reservation open now',
      tone: 'Friendly',
      channels: ['LinkedIn', 'Internal Announcement'],
      additionalInstructions: 'Include clear registration reminder.',
      sheetSynced: true,
      lastSyncedAt: '2026-12-13T11:15:00.000Z',
      updatedAt: '2026-12-13T11:15:00.000Z',
    },
    {
      campaign_id: 'cmp-seed-04',
      campaignName: 'Brand Refresh 2026',
      productName: 'MarketFlow Design System',
      productDescription:
        'Refreshed visual identity, accessible color tokens, and cohesive creative guidelines across all touchpoints.',
      targetAudience: 'Design-forward product and brand teams',
      objective: 'Brand Awareness',
      keyMessages: 'Modern indigo-violet visual language\nBuilt for clarity and speed',
      tone: 'Creative',
      channels: ['Instagram', 'LinkedIn'],
      additionalInstructions: '',
      sheetSynced: true,
      lastSyncedAt: '2026-12-14T16:45:00.000Z',
      updatedAt: '2026-12-14T16:45:00.000Z',
    },
  ]
}

function getSeedContents() {
  const slot1 = buildRelativeFutureDateTime(2, 10, 0)
  const slot2 = buildRelativeFutureDateTime(4, 14, 30)

  return [
    {
      content_id: 'cnt-seed-01',
      campaign_id: 'cmp-seed-01',
      title: 'Q1 Platform Release — LinkedIn',
      campaignName: 'Q1 Platform Release',
      platform: 'LinkedIn',
      date: 'Dec 10, 2026',
      submittedAt: 'Dec 9, 2026',
      scheduledAt: null,
      status: 'Published',
      text: 'Introducing a smarter way forward: MarketFlow Studio 2.0.\n\nBuilt for B2B SaaS marketing leads who want unified campaign planning and faster team approvals across every channel.\n\n#MarketFlow #ProductLaunch',
      generatedText:
        'Introducing a smarter way forward: MarketFlow Studio 2.0.\n\nBuilt for B2B SaaS marketing leads who want unified campaign planning and faster team approvals across every channel.\n\n#MarketFlow #ProductLaunch',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-1',
          author: 'Alex Rivera',
          action: 'Approved',
          text: 'Strong opening hook and clear value prop.',
          createdAt: 'Dec 9, 2026 at 4:15 PM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-1',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 9, 2026 at 2:00 PM',
        },
        {
          id: 'act-seed-2',
          actor: 'Alex Rivera',
          action: 'Approved',
          note: 'Strong opening hook and clear value prop.',
          createdAt: 'Dec 9, 2026 at 4:15 PM',
        },
        {
          id: 'act-seed-3',
          actor: 'Maya Lin',
          action: 'Published',
          note: 'Live on LinkedIn',
          createdAt: 'Dec 10, 2026 at 9:00 AM',
        },
      ],
      updatedAt: '2026-12-10T09:00:00.000Z',
    },
    {
      content_id: 'cnt-seed-02',
      campaign_id: 'cmp-seed-02',
      title: 'Winter Demand Gen — LinkedIn',
      campaignName: 'Winter Demand Gen',
      platform: 'LinkedIn',
      date: formatDisplayDate(new Date(slot1)),
      submittedAt: 'Dec 11, 2026',
      scheduledAt: slot1,
      status: 'Scheduled',
      text: 'Still losing hours to manual workflows? Workflow Playbooks gives growth marketers ready-to-use templates to launch campaigns in minutes.\n\n#GrowthMarketing #DemandGen',
      generatedText:
        'Still losing hours to manual workflows? Workflow Playbooks gives growth marketers ready-to-use templates to launch campaigns in minutes.\n\n#GrowthMarketing #DemandGen',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-2',
          author: 'Alex Rivera',
          action: 'Approved',
          text: 'Ready for LinkedIn scheduling.',
          createdAt: 'Dec 12, 2026 at 11:00 AM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-4',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 11, 2026 at 3:10 PM',
        },
        {
          id: 'act-seed-5',
          actor: 'Alex Rivera',
          action: 'Approved',
          note: 'Ready for LinkedIn scheduling.',
          createdAt: 'Dec 12, 2026 at 11:00 AM',
        },
        {
          id: 'act-seed-6',
          actor: 'Maya Lin',
          action: 'Scheduled',
          note: `Scheduled for ${formatDisplayDateTime(slot1)}`,
          createdAt: 'Dec 12, 2026 at 2:30 PM',
        },
      ],
      updatedAt: '2026-12-12T14:30:00.000Z',
    },
    {
      content_id: 'cnt-seed-03',
      campaign_id: 'cmp-seed-03',
      title: 'Customer Summit 2026 — Internal Announcement',
      campaignName: 'Customer Summit 2026',
      platform: 'Internal Announcement',
      date: 'Dec 13, 2026',
      submittedAt: 'Dec 13, 2026',
      scheduledAt: null,
      status: 'Approved',
      text: 'Announcement: Customer Summit 2026 — MarketFlow Live Summit\n\nHey team! Early-bird registration opens this week. Please share the invite link with key customer accounts.',
      generatedText:
        'Announcement: Customer Summit 2026 — MarketFlow Live Summit\n\nHey team! Early-bird registration opens this week. Please share the invite link with key customer accounts.',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-3',
          author: 'Jordan Lee',
          action: 'Approved',
          text: 'Approved — please pick a launch morning slot on the calendar.',
          createdAt: 'Dec 13, 2026 at 11:15 AM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-7',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 13, 2026 at 9:40 AM',
        },
        {
          id: 'act-seed-8',
          actor: 'Jordan Lee',
          action: 'Approved',
          note: 'Approved — please pick a launch morning slot on the calendar.',
          createdAt: 'Dec 13, 2026 at 11:15 AM',
        },
      ],
      updatedAt: '2026-12-13T11:15:00.000Z',
    },
    {
      content_id: 'cnt-seed-04',
      campaign_id: 'cmp-seed-04',
      title: 'Brand Refresh 2026 — Instagram',
      campaignName: 'Brand Refresh 2026',
      platform: 'Instagram',
      date: 'Dec 14, 2026',
      submittedAt: 'Dec 14, 2026',
      scheduledAt: null,
      status: 'Rejected',
      text: 'Less friction. More flow. Meet the newest chapter of our MarketFlow Design System ✨\n\n#BrandRefresh #DesignSystems',
      generatedText:
        'Less friction. More flow. Meet the newest chapter of our MarketFlow Design System ✨\n\n#BrandRefresh #DesignSystems',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-4',
          author: 'Alex Rivera',
          action: 'Rejected',
          text: 'Hold off until final visual carousel assets are signed off by Brand.',
          createdAt: 'Dec 14, 2026 at 4:45 PM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-9',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 14, 2026 at 1:15 PM',
        },
        {
          id: 'act-seed-10',
          actor: 'Alex Rivera',
          action: 'Rejected',
          note: 'Hold off until final visual carousel assets are signed off by Brand.',
          createdAt: 'Dec 14, 2026 at 4:45 PM',
        },
      ],
      updatedAt: '2026-12-14T16:45:00.000Z',
    },
    {
      content_id: 'cnt-seed-05',
      campaign_id: 'cmp-seed-02',
      title: 'Winter Demand Gen — Instagram',
      campaignName: 'Winter Demand Gen',
      platform: 'Instagram',
      date: 'Dec 15, 2026',
      submittedAt: null,
      scheduledAt: null,
      status: 'Draft',
      text: 'Ready to level up your daily workflow? 🚀 Workflow Playbooks helps growth teams launch high-converting campaigns in minutes.\n\n#MarketingFlow #ContentStrategy',
      generatedText:
        'Ready to level up your daily workflow? 🚀 Workflow Playbooks helps growth teams launch high-converting campaigns in minutes.\n\n#MarketingFlow #ContentStrategy',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [],
      activityHistory: [
        {
          id: 'act-seed-11',
          actor: 'Maya Lin',
          action: 'Created draft',
          note: '',
          createdAt: 'Dec 15, 2026 at 10:20 AM',
        },
      ],
      updatedAt: '2026-12-15T10:20:00.000Z',
    },
    {
      content_id: 'cnt-seed-06',
      campaign_id: 'cmp-seed-01',
      title: 'Q1 Platform Release — Instagram',
      campaignName: 'Q1 Platform Release',
      platform: 'Instagram',
      date: 'Dec 15, 2026',
      submittedAt: 'Dec 15, 2026',
      scheduledAt: null,
      status: 'Pending Approval',
      text: 'Say hello to MarketFlow Studio 2.0 ✨\n\nUnified campaign planning, multi-channel drafting, and faster approvals — built for lean marketing teams.\n\n• Cut turnaround time in half\n• Keep brand voice consistent\n\n#MarketFlow #ProductLaunch #MarketingOps',
      generatedText:
        'Say hello to MarketFlow Studio 2.0 ✨\n\nUnified campaign planning, multi-channel drafting, and faster approvals — built for lean marketing teams.\n\n• Cut turnaround time in half\n• Keep brand voice consistent\n\n#MarketFlow #ProductLaunch #MarketingOps',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [],
      activityHistory: [
        {
          id: 'act-seed-12',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: 'Ready for Q1 social review',
          createdAt: 'Dec 15, 2026 at 3:45 PM',
        },
      ],
      updatedAt: '2026-12-15T15:45:00.000Z',
    },
    {
      content_id: 'cnt-seed-07',
      campaign_id: 'cmp-seed-03',
      title: 'Customer Summit 2026 — LinkedIn',
      campaignName: 'Customer Summit 2026',
      platform: 'LinkedIn',
      date: 'Dec 15, 2026',
      submittedAt: 'Dec 15, 2026',
      scheduledAt: null,
      status: 'Changes Requested',
      text: 'Quick story we are thrilled to share with you!\n\nMarketFlow Live Summit brings together marketing leaders for live campaign tear-downs and roadmap previews.\n\nSave your spot early and join us live!\n\n#MarketFlow #CustomerSummit',
      generatedText:
        'Quick story we are thrilled to share with you!\n\nMarketFlow Live Summit brings together marketing leaders for live campaign tear-downs and roadmap previews.\n\nSave your spot early and join us live!\n\n#MarketFlow #CustomerSummit',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-5',
          author: 'Jordan Lee',
          action: 'Changes Requested',
          text: 'Please mention the early-bird registration deadline and add 2 bullet highlights on the speaker sessions.',
          createdAt: 'Dec 15, 2026 at 5:10 PM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-13',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 15, 2026 at 1:30 PM',
        },
        {
          id: 'act-seed-14',
          actor: 'Jordan Lee',
          action: 'Requested changes',
          note: 'Please mention the early-bird registration deadline and add 2 bullet highlights on the speaker sessions.',
          createdAt: 'Dec 15, 2026 at 5:10 PM',
        },
      ],
      updatedAt: '2026-12-15T17:10:00.000Z',
    },
    {
      content_id: 'cnt-seed-08',
      campaign_id: 'cmp-seed-01',
      title: 'Q1 Platform Release — Internal Announcement',
      campaignName: 'Q1 Platform Release',
      platform: 'Internal Announcement',
      date: formatDisplayDate(new Date(slot2)),
      submittedAt: 'Dec 14, 2026',
      scheduledAt: slot2,
      status: 'Scheduled',
      text: 'Announcement: Q1 Platform Release — MarketFlow Studio 2.0\n\nTeam update: Our Q1 rollout goes live this week. Review the customer FAQ in the launch doc before external announcements.',
      generatedText:
        'Announcement: Q1 Platform Release — MarketFlow Studio 2.0\n\nTeam update: Our Q1 rollout goes live this week. Review the customer FAQ in the launch doc before external announcements.',
      variationIndex: 0,
      isEdited: false,
      reviewerComments: [
        {
          id: 'cmt-seed-6',
          author: 'Alex Rivera',
          action: 'Approved',
          text: 'Clear and concise for GTM teams.',
          createdAt: 'Dec 14, 2026 at 3:00 PM',
        },
      ],
      activityHistory: [
        {
          id: 'act-seed-15',
          actor: 'Maya Lin',
          action: 'Submitted for approval',
          note: '',
          createdAt: 'Dec 14, 2026 at 11:00 AM',
        },
        {
          id: 'act-seed-16',
          actor: 'Alex Rivera',
          action: 'Approved',
          note: 'Clear and concise for GTM teams.',
          createdAt: 'Dec 14, 2026 at 3:00 PM',
        },
        {
          id: 'act-seed-17',
          actor: 'Maya Lin',
          action: 'Scheduled',
          note: `Scheduled for ${formatDisplayDateTime(slot2)}`,
          createdAt: 'Dec 14, 2026 at 4:00 PM',
        },
      ],
      updatedAt: '2026-12-14T16:00:00.000Z',
    },
  ]
}

function normalizeContentItem(item) {
  return {
    ...item,
    submittedAt: item.submittedAt ?? null,
    scheduledAt: item.scheduledAt ?? null,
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
  const seedCampaigns = getSeedCampaigns()
  const seedContents = getSeedContents()

  if (window.localStorage.getItem(CAMPAIGNS_KEY) === null) {
    window.localStorage.setItem(CAMPAIGNS_KEY, JSON.stringify(seedCampaigns))
  }
  if (window.localStorage.getItem(CONTENTS_KEY) === null) {
    window.localStorage.setItem(CONTENTS_KEY, JSON.stringify(seedContents))
    window.localStorage.setItem(SCHEMA_VERSION_KEY, '2')
    return
  }

  // Migrate v1 seeded records smoothly without discarding user-created data
  if (window.localStorage.getItem(SCHEMA_VERSION_KEY) !== '2') {
    const existing = readStorage(CONTENTS_KEY, []) || []
    const existingIds = new Set(existing.map((i) => i.content_id))
    const seedById = new Map(seedContents.map((s) => [s.content_id, s]))

    const migrated = existing.map((item) => {
      const normalized = normalizeContentItem(item)
      if (normalized.status === 'Scheduled' && !normalized.scheduledAt) {
        const seedMatch = seedById.get(normalized.content_id)
        return {
          ...normalized,
          scheduledAt: seedMatch?.scheduledAt || buildRelativeFutureDateTime(2, 10, 0),
        }
      }
      return normalized
    })

    for (const seedItem of seedContents) {
      if (!existingIds.has(seedItem.content_id)) {
        migrated.push(seedItem)
      }
    }

    window.localStorage.setItem(CONTENTS_KEY, JSON.stringify(migrated))
    window.localStorage.setItem(SCHEMA_VERSION_KEY, '2')
  }
}

export function getCampaigns() {
  ensureInitialized()
  const list = readStorage(CAMPAIGNS_KEY, []) || []
  return list.map((c) => ({
    ...c,
    sheetSynced:
      typeof c.sheetSynced === 'boolean'
        ? c.sheetSynced
        : c.campaign_id?.startsWith('cmp-seed-'),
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
export function submitContentForApproval(draft, actor = 'Maya Lin') {
  const isResubmit = draft.status === 'Changes Requested'
  const today = formatDisplayDate()
  return upsertContent({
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
  })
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
