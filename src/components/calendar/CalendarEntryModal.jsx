import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  CalendarX2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  Send,
  X,
} from 'lucide-react'
import { isAutoPublishChannel } from '../../data/briefOptions'
import {
  formatDisplayDateTime,
  isFutureDateTime,
  toLocalDateKey,
} from '../../services/dateUtils'
import { PlatformBadge } from '../ui/PlatformBadge'
import { PostAuditTrail } from '../ui/PostAuditTrail'
import { StatusBadge } from '../ui/StatusBadge'

function splitDateTimeParts(value) {
  const raw = String(value || '')
  const [datePart = '', timeRaw = ''] = raw.split('T')
  return {
    datePart: datePart.slice(0, 10),
    timePart: timeRaw.slice(0, 5),
  }
}

/**
 * Modal for viewing a scheduled calendar entry, rescheduling it, or cancelling its schedule.
 */
export function CalendarEntryModal({
  entry,
  timeZone,
  canManage = true,
  linkedinStatus,
  onClose,
  onReschedule,
  onCancelSchedule,
  onPublishLinkedIn,
  onSendEmail,
  onMarkPublished,
  onConnectLinkedIn,
}) {
  const [datePart, setDatePart] = useState('')
  const [timePart, setTimePart] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCancelling, setIsCancelling] = useState(false)
  const [isPublishing, setIsPublishing] = useState(false)
  const [livePostUrl, setLivePostUrl] = useState('')
  const [copied, setCopied] = useState(false)

  const entryId = entry?.content_id || null
  const entryScheduledAt = entry?.scheduledAt || ''

  useEffect(() => {
    if (!entryId) return
    const parts = splitDateTimeParts(entryScheduledAt)
    setDatePart(parts.datePart)
    setTimePart(parts.timePart || '10:00')
    setError('')
    setIsSubmitting(false)
    setIsCancelling(false)
    setIsPublishing(false)
    setLivePostUrl('')
    setCopied(false)
  }, [entryId, entryScheduledAt])

  if (!entry) return null

  const minDate = toLocalDateKey(new Date())
  const busy = isSubmitting || isCancelling || isPublishing
  const isLinkedIn = entry.platform === 'LinkedIn'
  const isEmail = entry.platform === 'Email'
  const isManualChannel = !isAutoPublishChannel(entry.platform)
  const isPublished = entry.status === 'Published'
  const isFailed = entry.status === 'Failed'

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(entry.text || '')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      // Clipboard unavailable
    }
  }

  const handleSendEmailClick = async () => {
    if (!onSendEmail) return
    setError('')
    setIsPublishing(true)
    try {
      await onSendEmail(entry.content_id)
    } finally {
      setIsPublishing(false)
    }
  }

  const handleMarkPublishedClick = async () => {
    if (!onMarkPublished) return
    setError('')
    setIsPublishing(true)
    try {
      await onMarkPublished(entry.content_id, { postUrl: livePostUrl })
    } finally {
      setIsPublishing(false)
    }
  }

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault()
    if (!datePart || !timePart) {
      setError('Please select both a date and time.')
      return
    }
    const nextDateTime = `${datePart}T${timePart}`
    if (!isFutureDateTime(nextDateTime)) {
      setError('Please select a valid future date and time.')
      return
    }
    if (nextDateTime === entryScheduledAt.slice(0, 16)) {
      setError('Please choose a different date or time to reschedule.')
      return
    }
    setError('')
    setIsSubmitting(true)
    try {
      await onReschedule(entry.content_id, nextDateTime)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCancelClick = async () => {
    setError('')
    setIsCancelling(true)
    try {
      await onCancelSchedule(entry.content_id)
    } finally {
      setIsCancelling(false)
    }
  }

  const handlePublishClick = async () => {
    if (!onPublishLinkedIn) return
    setError('')
    setIsPublishing(true)
    try {
      await onPublishLinkedIn(entry.content_id)
    } finally {
      setIsPublishing(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-entry-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PlatformBadge platform={entry.platform} />
              <StatusBadge status={entry.status} />
              {entry.googleEventId && (
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                  Synced to Google Calendar
                </span>
              )}
            </div>
            <h3
              id="calendar-entry-title"
              className="mt-2 truncate text-base font-semibold text-slate-900 dark:text-white"
            >
              {entry.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Campaign: {entry.campaignName} ·{' '}
              {isPublished
                ? `Published${entry.scheduledAt ? ` (slot: ${formatDisplayDateTime(entry.scheduledAt)})` : ''}`
                : `Scheduled for ${formatDisplayDateTime(entry.scheduledAt)}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close entry modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Post Preview
              </span>
              {isManualChannel && (
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  {copied ? 'Copied' : 'Copy Text'}
                </button>
              )}
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
              {entry.text}
            </div>
          </div>

          {entry.imageUrl && (
            <div>
              <span className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
                Attached Visual
              </span>
              <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/60">
                <img
                  src={entry.imageUrl}
                  alt={`${entry.platform} visual`}
                  className="max-h-64 w-full object-contain"
                />
              </div>
            </div>
          )}

          {isLinkedIn && isPublished && (
            <div className="flex flex-col gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Published to LinkedIn</p>
                  {entry.publishedAt && (
                    <p className="mt-0.5 opacity-85">
                      {new Date(entry.publishedAt).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>
              {entry.linkedinPostUrl && (
                <a
                  href={entry.linkedinPostUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                >
                  View on LinkedIn
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {isManualChannel && entry.status === 'Ready to Publish' && (
            <div className="space-y-2 rounded-xl border border-fuchsia-200/90 bg-fuchsia-50/75 p-3.5 text-xs text-fuchsia-900 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-200">
              <p className="font-semibold">Ready to publish manually on {entry.platform}</p>
              <p className="text-[11px] opacity-90">
                Copy the text above, post it on {entry.platform}, then click Mark as Published.
              </p>
              {canManage && (
                <input
                  type="url"
                  value={livePostUrl}
                  onChange={(e) => setLivePostUrl(e.target.value)}
                  placeholder="Optional: live post URL"
                  className="h-8 w-full rounded-lg border border-fuchsia-200 bg-white px-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-fuchsia-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              )}
            </div>
          )}

          {isEmail && isPublished && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              <Mail className="h-4 w-4 shrink-0" />
              <span className="font-medium">
                Email sent to {entry.emailSentCount || 0} recipient
                {entry.emailSentCount === 1 ? '' : 's'}
                {entry.emailFailedCount > 0 ? ` (${entry.emailFailedCount} failed)` : ''}
              </span>
            </div>
          )}

          {isLinkedIn && isFailed && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-xs text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Auto-publish failed</p>
                  <p className="mt-0.5 leading-relaxed">
                    {entry.publishError || 'LinkedIn publishing failed. Please check your connection and retry.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {isLinkedIn && entry.status === 'Scheduled' && !linkedinStatus?.connected && (
            <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {linkedinStatus?.needsReconnect
                    ? 'LinkedIn permission expired. Reconnect to enable automatic publishing.'
                    : 'LinkedIn is not connected yet. Connect your profile so this post auto-publishes on schedule.'}
                </span>
              </div>
              {canManage && onConnectLinkedIn && (
                <button
                  type="button"
                  onClick={onConnectLinkedIn}
                  className="shrink-0 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                >
                  {linkedinStatus?.needsReconnect ? 'Reconnect' : 'Connect LinkedIn'}
                </button>
              )}
            </div>
          )}

          {!isPublished && canManage && (
            <form
              onSubmit={handleRescheduleSubmit}
              noValidate
              className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="reschedule-date-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Reschedule Date & Time
                </label>
                {timeZone && (
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Timezone: {timeZone}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="reschedule-date-input"
                  type="date"
                  min={minDate}
                  value={datePart}
                  disabled={busy}
                  onChange={(e) => {
                    setDatePart(e.target.value)
                    setError('')
                  }}
                  aria-label="Reschedule date"
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                />
                <input
                  id="reschedule-time-input"
                  type="time"
                  value={timePart}
                  disabled={busy}
                  onChange={(e) => {
                    setTimePart(e.target.value)
                    setError('')
                  }}
                  aria-label="Reschedule time"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 sm:w-36 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CalendarClock className="h-4 w-4" />
                  )}
                  {isSubmitting ? 'Rescheduling...' : 'Reschedule'}
                </button>
              </div>
              {error && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
              )}
            </form>
          )}

          <PostAuditTrail activityHistory={entry.activityHistory} />
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {!canManage && !isPublished && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Approver permission required to reschedule or publish.
              </span>
            )}

            {canManage && !isPublished && (
              <button
                type="button"
                disabled={busy}
                onClick={handleCancelClick}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
              >
                {isCancelling ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CalendarX2 className="h-4 w-4" />
                )}
                {isCancelling ? 'Cancelling...' : 'Cancel Schedule'}
              </button>
            )}

            {canManage && isEmail && !isPublished && onSendEmail && (
              <button
                type="button"
                disabled={busy}
                onClick={handleSendEmailClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPublishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {isPublishing
                  ? 'Sending...'
                  : isFailed
                    ? 'Retry Email Send'
                    : 'Send Email Now'}
              </button>
            )}

            {canManage && isManualChannel && !isPublished && onMarkPublished && (
              <button
                type="button"
                disabled={busy}
                onClick={handleMarkPublishedClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPublishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {isPublishing ? 'Saving...' : 'Mark as Published'}
              </button>
            )}

            {canManage && isLinkedIn && !isPublished && onPublishLinkedIn && (
              <button
                type="button"
                disabled={busy}
                onClick={handlePublishClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPublishing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                {isPublishing
                  ? 'Publishing...'
                  : isFailed
                    ? 'Retry Publish'
                    : 'Publish to LinkedIn Now'}
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
