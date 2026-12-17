import { normalizeTones } from '../data/briefOptions.js'

const API_BASE = (import.meta?.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '')

async function requestJson(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  })

  if (response.status === 204) {
    return null
  }

  const rawText = await response.text()
  let parsed = null
  if (rawText) {
    try {
      parsed = JSON.parse(rawText)
    } catch {
      parsed = { detail: rawText }
    }
  }

  if (!response.ok) {
    const message =
      parsed?.detail || parsed?.message || `Request failed with status ${response.status}`
    const error = new Error(typeof message === 'string' ? message : JSON.stringify(message))
    error.status = response.status
    throw error
  }

  return parsed
}

export function saveCampaignToBackend(brief) {
  return requestJson('/campaigns', {
    method: 'POST',
    body: JSON.stringify({
      campaign_id: brief.campaign_id || undefined,
      campaignName: (brief.campaignName || '').trim(),
      productName: (brief.productName || '').trim(),
      productDescription: (brief.productDescription || '').trim(),
      targetAudience: (brief.targetAudience || '').trim(),
      objective: brief.objective,
      keyMessages: (brief.keyMessages || '').trim(),
      tone: normalizeTones(brief.tone),
      channels: Array.isArray(brief.channels) ? brief.channels : [],
      additionalInstructions: (brief.additionalInstructions || '').trim(),
      sheetSynced: Boolean(brief.sheetSynced),
    }),
  })
}

export function fetchCampaignsFromBackend() {
  return requestJson('/campaigns')
}

export function fetchCampaignDetailFromBackend(campaignId) {
  return requestJson(`/campaigns/${encodeURIComponent(campaignId)}`)
}

export function triggerContentGeneration({
  campaign_id,
  channels,
  additional_instructions,
  idempotency_key,
}) {
  return requestJson('/content/generate', {
    method: 'POST',
    body: JSON.stringify({
      campaign_id,
      channels,
      additional_instructions: additional_instructions || '',
      idempotency_key,
    }),
  })
}

export function fetchGenerationStatus(requestId) {
  return requestJson(`/content/generation/${encodeURIComponent(requestId)}`)
}

export function fetchAllContentsFromBackend() {
  return requestJson('/content')
}

export function upsertContentOnBackend(item) {
  return requestJson(`/content/${encodeURIComponent(item.content_id)}`, {
    method: 'PUT',
    body: JSON.stringify(item),
  })
}

export function regenerateContentOnBackend(contentId, additionalInstructions) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/regenerate`, {
    method: 'POST',
    body: JSON.stringify({
      additional_instructions: additionalInstructions ?? null,
    }),
  })
}

export function deleteContentOnBackend(contentId) {
  return requestJson(`/content/${encodeURIComponent(contentId)}`, {
    method: 'DELETE',
  })
}

export function fetchApprovalQueue({ search = '', platform = 'All', status = 'All' } = {}) {
  const params = new URLSearchParams()
  if (search.trim()) params.set('search', search.trim())
  if (platform && platform !== 'All') params.set('platform', platform)
  if (status && status !== 'All') params.set('status', status)
  const qs = params.toString()
  return requestJson(`/approvals${qs ? `?${qs}` : ''}`)
}

export function reviewApprovalItem(contentId, { decision, text, comment = '', actor = 'Alex Rivera' }) {
  return requestJson(`/approvals/${encodeURIComponent(contentId)}/review`, {
    method: 'POST',
    body: JSON.stringify({
      decision,
      text,
      comment,
      actor,
    }),
  })
}

export function scheduleContentOnBackend(contentId, { scheduledAt, timeZone = 'UTC', actor = 'Maya Lin' }) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/schedule`, {
    method: 'POST',
    body: JSON.stringify({ scheduledAt, timeZone, actor }),
  })
}

export function cancelScheduleOnBackend(contentId, actor = 'Maya Lin') {
  return requestJson(`/content/${encodeURIComponent(contentId)}/cancel-schedule`, {
    method: 'POST',
    body: JSON.stringify({ actor }),
  })
}

export function revertContentToDraftOnBackend(contentId, actor = 'Maya Lin') {
  return requestJson(`/content/${encodeURIComponent(contentId)}/revert-to-draft`, {
    method: 'POST',
    body: JSON.stringify({ actor }),
  })
}

export function fetchGoogleCalendarStatus() {
  return requestJson('/google-calendar/status')
}

export function getGoogleCalendarAuthUrl(redirectUrl) {
  const qs = redirectUrl ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''
  return requestJson(`/google-calendar/auth-url${qs}`)
}

export function fetchGoogleCalendars() {
  return requestJson('/google-calendar/calendars')
}

export function selectGoogleCalendar(calendarId, calendarName) {
  return requestJson('/google-calendar/select-calendar', {
    method: 'POST',
    body: JSON.stringify({ calendarId, calendarName }),
  })
}

export function disconnectGoogleCalendar() {
  return requestJson('/google-calendar/disconnect', {
    method: 'POST',
  })
}

export function fetchGoogleCalendarEvents(startIso, endIso) {
  const params = new URLSearchParams({ start: startIso, end: endIso })
  return requestJson(`/google-calendar/events?${params.toString()}`)
}

export function syncScheduledPostsToGoogle(timeZone) {
  const qs = timeZone ? `?timeZone=${encodeURIComponent(timeZone)}` : ''
  return requestJson(`/google-calendar/sync-scheduled${qs}`, {
    method: 'POST',
  })
}
