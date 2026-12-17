import { useEffect, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'
import { buildRelativeFutureDateTime, isFutureDateTime, toDateTimeLocalValue } from '../../services/dateUtils'
import { PlatformBadge } from '../ui/PlatformBadge'

function getDefaultDateTime(initialDateKey) {
  if (initialDateKey) {
    const candidate = `${initialDateKey}T10:00`
    if (isFutureDateTime(candidate)) return candidate
  }
  return buildRelativeFutureDateTime(1, 10, 0)
}

/**
 * Reusable modal for scheduling an Approved content item at a future date and time.
 */
export function ScheduleModal({
  isOpen,
  approvedItems,
  initialContentId = '',
  initialDateKey = '',
  onSchedule,
  onClose,
}) {
  const [selectedId, setSelectedId] = useState('')
  const [dateTime, setDateTime] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    const fallbackId = approvedItems[0]?.content_id || ''
    setSelectedId(initialContentId || fallbackId)
    setDateTime(getDefaultDateTime(initialDateKey))
    setError('')
  }, [isOpen, initialContentId, initialDateKey, approvedItems])

  if (!isOpen) return null

  const selectedItem = approvedItems.find((item) => item.content_id === selectedId) || null
  const minDateTime = toDateTimeLocalValue(new Date())

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!selectedId) {
      setError('Please select an approved content item to schedule.')
      return
    }
    if (!isFutureDateTime(dateTime)) {
      setError('Please pick a valid future date and time.')
      return
    }
    onSchedule(selectedId, dateTime)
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
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
              </div>
            )}

            <div>
              <label
                htmlFor="schedule-datetime-input"
                className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Publish Date & Time
              </label>
              <input
                id="schedule-datetime-input"
                type="datetime-local"
                min={minDateTime}
                value={dateTime}
                onChange={(e) => {
                  setDateTime(e.target.value)
                  setError('')
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100"
              />
              {error && (
                <p className="mt-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:from-indigo-500 hover:to-violet-500"
              >
                Confirm Schedule
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
