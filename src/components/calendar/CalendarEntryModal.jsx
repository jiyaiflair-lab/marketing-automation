import { useEffect, useState } from 'react'
import { CalendarClock, CalendarX2, X } from 'lucide-react'
import {
  formatDisplayDateTime,
  isFutureDateTime,
  toDateTimeLocalValue,
} from '../../services/dateUtils'
import { PlatformBadge } from '../ui/PlatformBadge'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Modal for viewing a scheduled calendar entry, rescheduling it, or cancelling its schedule.
 */
export function CalendarEntryModal({ entry, onClose, onReschedule, onCancelSchedule }) {
  const [nextDateTime, setNextDateTime] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!entry) return
    setNextDateTime(entry.scheduledAt || '')
    setError('')
  }, [entry])

  if (!entry) return null

  const minDateTime = toDateTimeLocalValue(new Date())

  const handleRescheduleSubmit = (e) => {
    e.preventDefault()
    if (!isFutureDateTime(nextDateTime)) {
      setError('Please select a valid future date and time.')
      return
    }
    setError('')
    onReschedule(entry.content_id, nextDateTime)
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
              Campaign: {entry.campaignName} · Currently scheduled for{' '}
              {formatDisplayDateTime(entry.scheduledAt)}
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
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
              Post Preview
            </span>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-200">
              {entry.text}
            </div>
          </div>

          <form onSubmit={handleRescheduleSubmit} className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <label
              htmlFor="reschedule-datetime-input"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Reschedule Date & Time
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="reschedule-datetime-input"
                type="datetime-local"
                min={minDateTime}
                value={nextDateTime}
                onChange={(e) => {
                  setNextDateTime(e.target.value)
                  setError('')
                }}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500"
              >
                <CalendarClock className="h-4 w-4" />
                Reschedule
              </button>
            </div>
            {error && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400">{error}</p>
            )}
          </form>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => onCancelSchedule(entry.content_id)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            <CalendarX2 className="h-4 w-4" />
            Cancel Schedule
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
