import { normalizeTones } from '../data/briefOptions.js'

const API_BASE = (import.meta?.env?.VITE_API_BASE_URL || '/api').replace(/\/$/, '')
const AUTH_TOKEN_KEY = 'marketflow_auth_token_v1'
export const AUTH_EXPIRED_EVENT = 'marketflow:auth-expired'

export function getAuthToken() {
  try {
    return window.localStorage.getItem(AUTH_TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

export function setAuthToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token)
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY)
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function requestJson(path, options = {}) {
  const token = getAuthToken()
  const skipAuthEvent = Boolean(options.skipAuthEvent)
  const fetchOptions = { ...options }
  delete fetchOptions.skipAuthEvent

  const response = await fetch(`${API_BASE}${path}`, {
    ...fetchOptions,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  })

  if (response.status === 204) {
    return null
  }

  const rawText = await response.text()
  let parsed = null
  let jsonError = false
  if (rawText) {
    try {
      parsed = JSON.parse(rawText)
    } catch {
      jsonError = true
      parsed = { detail: rawText }
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuthEvent && typeof window !== 'undefined') {
      setAuthToken('')
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT))
    }
    const message =
      parsed?.detail || parsed?.message || `Request failed with status ${response.status}`
    const error = new Error(typeof message === 'string' ? message : JSON.stringify(message))
    error.status = response.status
    throw error
  }

  if (jsonError) {
    throw new Error('Unexpected non-JSON response from API. Ensure the backend proxy is running.')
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
      assignedApproverId: brief.assignedApproverId || null,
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
  mode = 'append',
}) {
  return requestJson('/content/generate', {
    method: 'POST',
    body: JSON.stringify({
      campaign_id,
      channels,
      additional_instructions: additional_instructions || '',
      idempotency_key,
      mode,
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

export function moveContentCampaignOnBackend(
  contentId,
  { targetCampaignId = null, newCampaignName = null, updateTitlePrefix = true } = {}
) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/move-campaign`, {
    method: 'POST',
    body: JSON.stringify({
      targetCampaignId: targetCampaignId || null,
      newCampaignName: newCampaignName && newCampaignName.trim() ? newCampaignName.trim() : null,
      updateTitlePrefix: Boolean(updateTitlePrefix),
    }),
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

export function fetchImageConfig() {
  return requestJson('/content/image-config')
}

export function generatePostImageOnBackend(contentId, { prompt = null, style = '', aspectRatio = null } = {}) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/generate-image`, {
    method: 'POST',
    body: JSON.stringify({
      prompt: prompt && prompt.trim() ? prompt.trim() : null,
      style: style || '',
      aspectRatio: aspectRatio || null,
    }),
  })
}

export function uploadPostImageOnBackend(contentId, { imageData, filename = 'custom-image.png' }) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/upload-image`, {
    method: 'POST',
    body: JSON.stringify({
      imageData,
      filename,
    }),
  })
}

export function removePostImageOnBackend(contentId) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/image`, {
    method: 'DELETE',
  })
}

export function deleteContentOnBackend(contentId) {
  return requestJson(`/content/${encodeURIComponent(contentId)}`, {
    method: 'DELETE',
  })
}

export function fetchApprovalQueue({
  search = '',
  platform = 'All',
  status = 'All',
  assignment = 'all',
} = {}) {
  const params = new URLSearchParams()
  if (search.trim()) params.set('search', search.trim())
  if (platform && platform !== 'All') params.set('platform', platform)
  if (status && status !== 'All') params.set('status', status)
  if (assignment && assignment !== 'all') params.set('assignment', assignment)
  const qs = params.toString()
  return requestJson(`/approvals${qs ? `?${qs}` : ''}`)
}

export function reassignApprovalItem(contentId, approverId) {
  return requestJson(`/approvals/${encodeURIComponent(contentId)}/reassign`, {
    method: 'POST',
    body: JSON.stringify({ approverId: approverId || null }),
  })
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

export function fetchLinkedInStatus() {
  return requestJson('/linkedin/status')
}

export function getLinkedInAuthUrl(redirectUrl) {
  const qs = redirectUrl ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''
  return requestJson(`/linkedin/auth-url${qs}`)
}

export function disconnectLinkedIn() {
  return requestJson('/linkedin/disconnect', {
    method: 'POST',
  })
}

export function publishContentToLinkedIn(contentId, actor = 'Maya Lin') {
  return requestJson(`/content/${encodeURIComponent(contentId)}/publish-linkedin`, {
    method: 'POST',
    body: JSON.stringify({ actor }),
  })
}

export function triggerDueLinkedInPosts() {
  return requestJson('/linkedin/publish-due', {
    method: 'POST',
  })
}

export function fetchGmailStatus() {
  return requestJson('/gmail/status')
}

export function getGmailAuthUrl(redirectUrl) {
  const qs = redirectUrl ? `?redirect=${encodeURIComponent(redirectUrl)}` : ''
  return requestJson(`/gmail/auth-url${qs}`)
}

export function disconnectGmail() {
  return requestJson('/gmail/disconnect', {
    method: 'POST',
  })
}

export function sendGmailTestEmail({ toEmail, subject, body }) {
  return requestJson('/gmail/test-send', {
    method: 'POST',
    body: JSON.stringify({ toEmail, subject, body }),
  })
}

export function fetchEmailContacts({ tag = '', search = '', subscribedOnly = false } = {}) {
  const params = new URLSearchParams()
  if (tag.trim()) params.set('tag', tag.trim())
  if (search.trim()) params.set('search', search.trim())
  if (subscribedOnly) params.set('subscribed_only', 'true')
  const qs = params.toString()
  return requestJson(`/gmail/contacts${qs ? `?${qs}` : ''}`)
}

export function createEmailContact(payload) {
  return requestJson('/gmail/contacts', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateEmailContact(contactId, payload) {
  return requestJson(`/gmail/contacts/${encodeURIComponent(contactId)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteEmailContact(contactId) {
  return requestJson(`/gmail/contacts/${encodeURIComponent(contactId)}`, {
    method: 'DELETE',
  })
}

export function importEmailContactsCsv({ csvText, defaultTags = [] }) {
  return requestJson('/gmail/contacts/import', {
    method: 'POST',
    body: JSON.stringify({ csvText, defaultTags }),
  })
}

export function sendContentEmail(contentId, { subject, targetTags } = {}) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/send-email`, {
    method: 'POST',
    body: JSON.stringify({
      subject: subject || undefined,
      targetTags: targetTags || undefined,
    }),
  })
}

export function fetchContentEmailSends(contentId) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/email-sends`)
}

export function markContentPublished(contentId, { postUrl = '', note = '' } = {}) {
  return requestJson(`/content/${encodeURIComponent(contentId)}/mark-published`, {
    method: 'POST',
    body: JSON.stringify({
      postUrl: postUrl.trim() || undefined,
      note: note.trim() || undefined,
    }),
  })
}

export function fetchIdeationSourcesStatus() {
  return requestJson('/ideation/sources-status')
}

export function fetchIdeationSessions() {
  return requestJson('/ideation/sessions')
}

export function createIdeationSession(context = {}) {
  return requestJson('/ideation/sessions', {
    method: 'POST',
    body: JSON.stringify({ context }),
  })
}

export function fetchIdeationSessionDetail(sessionId) {
  return requestJson(`/ideation/sessions/${encodeURIComponent(sessionId)}`)
}

export function deleteIdeationSession(sessionId) {
  return requestJson(`/ideation/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}

export function sendIdeationMessage(
  sessionId,
  { message, context, fetchTrends = true, useBrandRag = true }
) {
  return requestJson(`/ideation/sessions/${encodeURIComponent(sessionId)}/chat`, {
    method: 'POST',
    body: JSON.stringify({ message, context, fetchTrends, useBrandRag }),
  })
}

export function convertIdeaToCampaign({ idea, context }) {
  return requestJson('/ideation/ideas/to-campaign', {
    method: 'POST',
    body: JSON.stringify({ idea, context }),
  })
}

export function fetchBrandDocs() {
  return requestJson('/ideation/rag/docs')
}

export function createBrandDoc({ title, filename = '', contentText }) {
  return requestJson('/ideation/rag/docs', {
    method: 'POST',
    body: JSON.stringify({ title, filename, contentText }),
  })
}

export function uploadBrandDocPdf({ title = '', filename = 'document.pdf', pdfData }) {
  return requestJson('/ideation/rag/docs/upload-pdf', {
    method: 'POST',
    body: JSON.stringify({ title, filename, pdfData }),
  })
}

export function deleteBrandDoc(docId) {
  return requestJson(`/ideation/rag/docs/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
  })
}

export function reindexBrandRag() {
  return requestJson('/ideation/rag/reindex', {
    method: 'POST',
  })
}

export function fetchUserMemories() {
  return requestJson('/ideation/memories')
}

export function createUserMemory(fact) {
  return requestJson('/ideation/memories', {
    method: 'POST',
    body: JSON.stringify({ fact }),
  })
}

export function deleteUserMemory(memoryId) {
  return requestJson(`/ideation/memories/${encodeURIComponent(memoryId)}`, {
    method: 'DELETE',
  })
}

export function fetchInAppNotifications(limit = 25) {
  return requestJson(`/notifications?limit=${encodeURIComponent(limit)}`)
}

export function markInAppNotificationRead(notificationId) {
  return requestJson(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: 'POST',
  })
}

export function markAllInAppNotificationsRead() {
  return requestJson('/notifications/read-all', {
    method: 'POST',
  })
}

export function fetchAuditLog({ search = '', category = 'all', platform = 'All' } = {}) {
  const params = new URLSearchParams()
  if (search.trim()) params.set('search', search.trim())
  if (category && category !== 'all') params.set('category', category)
  if (platform && platform !== 'All') params.set('platform', platform)
  const qs = params.toString()
  return requestJson(`/audit-log${qs ? `?${qs}` : ''}`)
}

export function fetchAuthSetupStatus() {
  return requestJson('/auth/setup-status', { skipAuthEvent: true })
}

export function bootstrapApproverAccount({ name, email, password, jobTitle }) {
  return requestJson('/auth/bootstrap', {
    method: 'POST',
    skipAuthEvent: true,
    body: JSON.stringify({ name, email, password, jobTitle }),
  })
}

export function loginWithPassword({ email, password }) {
  return requestJson('/auth/login', {
    method: 'POST',
    skipAuthEvent: true,
    body: JSON.stringify({ email, password }),
  })
}

export function fetchCurrentUser() {
  return requestJson('/auth/me')
}

export function updateCurrentUserProfile({ name, jobTitle }) {
  return requestJson('/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({ name, jobTitle }),
  })
}

export function fetchTeamUsers() {
  return requestJson('/users')
}

export function fetchActiveApprovers() {
  return requestJson('/users/approvers')
}

export function createTeamUser({ name, email, password, role, jobTitle, defaultApproverId }) {
  return requestJson('/users', {
    method: 'POST',
    body: JSON.stringify({
      name,
      email,
      password,
      role,
      jobTitle,
      defaultApproverId: role === 'creator' ? defaultApproverId || null : null,
    }),
  })
}

export function updateTeamUser(userId, patch) {
  return requestJson(`/users/${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  })
}

export function fetchNotificationSettings() {
  return requestJson('/notifications/settings')
}

export function saveNotificationSettings({ enabled, events }) {
  return requestJson('/notifications/settings', {
    method: 'PUT',
    body: JSON.stringify({
      enabled: Boolean(enabled),
      events: events || {},
    }),
  })
}
