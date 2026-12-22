import { useEffect, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, Loader2, X } from 'lucide-react'
import {
  buildRelativeFutureDateTime,
  isFutureDateTime,
  toLocalDateKey,
} from '../../services/dateUtils'
import { PlatformBadge } from '../ui/PlatformBadge'

function getDefaultDateTime(initialDateKey) {
  if (initialDateKey) {
    const candidate = `${initialDateKey}T10:00`
    if (isFutureDateTime(candidate)) return candidate
  }
  return buildRelativeFutureDateTime(1, 10, 0)
}

function splitDateTimeParts(value) {
  const raw = String(value || '')
  const [datePart = '', timeRaw = ''] = raw.split('T')
  return {
    datePart: datePart.slice(0, 10),
    timePart: timeRaw.slice(0, 5),
  }
}

/**
 * Reusable modal for scheduling an Approved content item at a future date and time.
 */
export function ScheduleModal({
  isOpen,
  approvedItems,
  initialContentId = '',
  initialDateKey = '',
  timeZone,
  linkedinStatus,
  onConnectLinkedIn,
  onSchedule,
  onClose,
}) {
  const [selectedId, setSelectedId] = useState('')
  const [datePart, setDatePart] = useState('')
  const [timePart, setTimePart] = useState('10:00')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const fallbackId = approvedItems[0]?.content_id || ''
    setSelectedId(initialContentId || fallbackId)
    const parts = splitDateTimeParts(getDefaultDateTime(initialDateKey))
    setDatePart(parts.datePart)
    setTimePart(parts.timePart || '10:00')
    setError('')
    setIsSubmitting(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialContentId, initialDateKey])

  if (!isOpen) return null

  const selectedItem = approvedItems.find((item) => item.content_id === selectedId) || null
  const isLinkedInItem = selectedItem?.platform === 'LinkedIn'
  const linkedInTextTooLong = isLinkedInItem && (selectedItem?.text || '').trim().length > 3000
  const minDate = toLocalDateKey(new Date())

  const selectedSlotExpiresAfterToken = (() => {
    if (!isLinkedInItem || !linkedinStatus?.connected || !linkedinStatus?.tokenExpiresAt) return false
    if (!datePart || !timePart) return false
    const slotDate = new Date(`${datePart}T${timePart}`)
    const expiresDate = new Date(linkedinStatus.tokenExpiresAt)
    if (Number.isNaN(slotDate.getTime()) || Number.isNaN(expiresDate.getTime())) return false
    return slotDate.getTime() > expiresDate.getTime()
  })()

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!selectedId) {
      setError('Please select an approved content item to schedule.')
      return
    }
    if (!datePart || !timePart) {
      setError('Please pick both a date and time.')
      return
    }
    const dateTime = `${datePart}T${timePart}`
    if (!isFutureDateTime(dateTime)) {
      setError('Please pick a valid future date and time.')
      return
    }
    setError('')
    setIsSubmitting(true)
    try {
      await onSchedule(selectedId, dateTime)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="schedule-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-white"
              >
                Schedule Content
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose an approved post and a future publishing slot.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {approvedItems.length === 0 ? (
          <div className="mt-5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-5 text-center dark:border-slate-700 dark:bg-slate-950/50">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No approved content ready to schedule
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Approve pending drafts in the Approval Queue before scheduling them on the calendar.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Close
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="schedule-content-select"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Approved Content
              </label>
              <select
                id="schedule-content-select"
                value={selectedId}
                onChange={(e) => {
                  setSelectedId(e.target.value)
                  setError('')
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
              >
                {approvedItems.map((item) => (
                  <option key={item.content_id} value={item.content_id}>
                    {item.title} ({item.platform})
                  </option>
                ))}
              </select>
            </div>

            {selectedItem && (
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
                <div className="flex items-center justify-between gap-2">
                  <PlatformBadge platform={selectedItem.platform} />
                  <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                    {selectedItem.campaignName}
                  </span>
                </div>
                <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {selectedItem.text}
                </p>
                {selectedItem.imageUrl && (
                  <div className="mt-2.5 flex items-center gap-2.5 rounded-lg border border-slate-200/80 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
                    <img
                      src={selectedItem.imageUrl}
                      alt={`${selectedItem.platform} preview`}
                      className="h-12 w-16 shrink-0 rounded-md object-cover"
                    />
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Attached image included — will publish with post text.
                    </span>
                  </div>
                )}
              </div>
            )}

            {isLinkedInItem && (
              <div className="space-y-2">
                {linkedinStatus?.connected ? (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Auto-publish enabled: this post{' '}
                      {selectedItem?.imageUrl ? '(text + image) ' : ''}will automatically publish to{' '}
                      <span className="font-semibold">{linkedinStatus.memberName}</span>&apos;s
                      LinkedIn profile at the scheduled time.
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        {linkedinStatus?.needsReconnect
                          ? 'LinkedIn permission expired. Reconnect before the scheduled time so this post can auto-publish.'
                          : 'Connect LinkedIn so this post can publish automatically at the scheduled time.'}
                      </span>
                    </div>
                    {onConnectLinkedIn && (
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

                {linkedinStatus?.connected &&
                  (linkedinStatus.expiringSoon || selectedSlotExpiresAfterToken) && (
                    <div className="flex flex-col gap-2 rounded-xl border border-amber-200/90 bg-amber-50/80 px-3 py-2.5 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          {selectedSlotExpiresAfterToken
                            ? 'Your LinkedIn permission expires before this scheduled time. Reconnect so auto-publishing succeeds.'
                            : `Your LinkedIn permission expires in ${linkedinStatus.daysUntilExpiry ?? 1} day${
                                linkedinStatus.daysUntilExpiry === 1 ? '' : 's'
                              }. Reconnect soon to avoid failed posts.`}
                        </span>
                      </div>
                      {onConnectLinkedIn && (
                        <button
                          type="button"
                          onClick={onConnectLinkedIn}
                          className="shrink-0 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
                        >
                          Reconnect
                        </button>
                      )}
                    </div>
                  )}

                {linkedInTextTooLong && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      This copy is {selectedItem.text.trim().length.toLocaleString()} characters.
                      LinkedIn posts must be 3,000 characters or fewer to auto-publish.
                    </span>
                  </div>
                )}
              </div>
            )}

            {selectedItem && selectedItem.platform === 'Email' && (
              <div className="flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-indigo-50/70 px-3 py-2 text-xs text-indigo-800 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-semibold">Auto-publish:</span> Will send via your connected
                  Gmail account at the scheduled time.
                </span>
              </div>
            )}

            {selectedItem && !['LinkedIn', 'Email'].includes(selectedItem.platform) && (
              <div className="flex items-start gap-2 rounded-xl border border-fuchsia-200/90 bg-fuchsia-50/75 px-3 py-2.5 text-xs text-fuchsia-900 dark:border-fuchsia-500/30 dark:bg-fuchsia-500/10 dark:text-fuchsia-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-fuchsia-600 dark:text-fuchsia-400" />
                <span>
                  <span className="font-semibold">Manual channel:</span> {selectedItem.platform}{' '}
                  does not auto-publish. At the scheduled time, status will switch to{' '}
                  <span className="font-semibold">Ready to Publish</span> and a Slack reminder will
                  be sent so you can copy, post, and mark it Published.
                </span>
              </div>
            )}

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="schedule-date-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Publish Date & Time
                </label>
                {timeZone && (
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                    Timezone: {timeZone}
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="schedule-date-input"
                  type="date"
                  min={minDate}
                  value={datePart}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    setDatePart(e.target.value)
                    setError('')
                  }}
                  aria-label="Publish date"
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                />
                <input
                  id="schedule-time-input"
                  type="time"
                  value={timePart}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    setTimePart(e.target.value)
                    setError('')
                  }}
                  aria-label="Publish time"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none disabled:opacity-60 sm:w-36 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
              {error && (
                <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                {isSubmitting ? 'Scheduling...' : 'Confirm Schedule'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
