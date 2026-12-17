import { Calendar, ExternalLink, MapPin, X } from 'lucide-react'
import { formatDisplayDateTime } from '../../services/dateUtils'

/**
 * Read-only modal displaying details of a live Google Calendar event.
 */
export function GoogleEventModal({ event, onClose }) {
  if (!event) return null

  const timeSummary = event.allDay
    ? 'All day'
    : `${formatDisplayDateTime(event.start)}${
        event.end && event.end !== event.start ? ` – ${formatDisplayDateTime(event.end)}` : ''
      }`

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-event-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4 dark:border-slate-800">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <Calendar className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              Google Calendar Event
            </span>
            <h3
              id="google-event-title"
              className="mt-2 truncate text-base font-semibold text-slate-900 dark:text-white"
            >
              {event.title}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{timeSummary}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close event modal"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        <div className="space-y-3 px-6 py-4 text-sm">
          {event.location && (
            <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span>{event.location}</span>
            </div>
          )}

          {event.description ? (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
              {event.description}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No additional description provided for this Google Calendar event.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-4 dark:border-slate-800">
          {event.htmlLink ? (
            <a
              href={event.htmlLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              Open in Google Calendar
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <span />
          )}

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
