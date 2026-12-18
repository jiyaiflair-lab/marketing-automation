import { CalendarClock, ChevronRight, Loader2, RotateCw } from 'lucide-react'
import { formatDisplayDateTime } from '../../services/dateUtils'
import { PlatformIcon } from '../ui/PlatformIcon'
import { StatusBadge } from '../ui/StatusBadge'

/**
 * Chronological list of upcoming scheduled and failed content entries needing attention.
 */
export function UpcomingScheduleList({
  items,
  retryingId = null,
  canManage = true,
  onSelectEntry,
  onRetryPublish,
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800/80 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800/80">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">
            Upcoming Schedule
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Scheduled posts ordered chronologically
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          {items.length} scheduled
        </span>
      </div>

      {items.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <CalendarClock className="h-5 w-5" />
          </div>
          <p className="mt-2.5 text-sm font-medium text-slate-800 dark:text-slate-200">
            No upcoming scheduled posts
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Use Schedule Content to assign an approved post to a future date and time.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
          {items.map((item) => (
            <li
              key={item.content_id}
              className="flex items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-indigo-50/30 dark:hover:bg-slate-800/40"
            >
              <button
                type="button"
                onClick={() => onSelectEntry(item)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 dark:border-slate-700 dark:bg-slate-800">
                  <PlatformIcon platform={item.platform} className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                    {item.campaignName} · {formatDisplayDateTime(item.scheduledAt)}
                  </p>
                  {item.status === 'Failed' && item.publishError && (
                    <p className="mt-0.5 truncate text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {item.publishError}
                    </p>
                  )}
                </div>
              </button>

              <div className="flex shrink-0 items-center gap-2.5">
                {canManage &&
                  item.platform === 'LinkedIn' &&
                  item.status === 'Failed' &&
                  onRetryPublish && (
                  <button
                    type="button"
                    disabled={retryingId === item.content_id}
                    onClick={() => onRetryPublish(item.content_id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-sky-500 disabled:opacity-60"
                  >
                    {retryingId === item.content_id ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RotateCw className="h-3 w-3" />
                    )}
                    Retry
                  </button>
                )}
                <StatusBadge status={item.status} />
                <button
                  type="button"
                  onClick={() => onSelectEntry(item)}
                  aria-label={`Open ${item.title}`}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
