import { History } from 'lucide-react'

function findLatestActor(history, matcher) {
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i]
    if (entry && matcher((entry.action || '').toLowerCase())) {
      return entry
    }
  }
  return null
}

/**
 * Compact per-post audit trail showing who approved, who published, and full activity history.
 */
export function PostAuditTrail({ activityHistory = [] }) {
  const entries = Array.isArray(activityHistory) ? activityHistory : []
  if (entries.length === 0) return null

  const approvalEntry = findLatestActor(entries, (a) => a === 'approved' || a.includes('approved'))
  const publishEntry = findLatestActor(
    entries,
    (a) => a.includes('published') && !a.includes('failed')
  )
  const reversed = [...entries].reverse()

  return (
    <div className="space-y-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400">
          <History className="h-3.5 w-3.5" />
          Audit Trail
        </span>
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {approvalEntry && (
            <span className="rounded-full bg-teal-50 px-2 py-0.5 font-medium text-teal-700 dark:bg-teal-500/15 dark:text-teal-300">
              Approved by {approvalEntry.actor}
            </span>
          )}
          {publishEntry && (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
              Published by {publishEntry.actor}
            </span>
          )}
        </div>
      </div>

      <ul className="max-h-40 space-y-2 overflow-y-auto rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/50">
        {reversed.map((act, idx) => (
          <li
            key={act.id || idx}
            className="flex items-start justify-between gap-3 text-xs leading-snug"
          >
            <div className="min-w-0">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {act.actor || 'System'}
              </span>{' '}
              <span className="text-slate-600 dark:text-slate-300">{act.action}</span>
              {act.note && (
                <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {act.note}
                </p>
              )}
            </div>
            <span className="shrink-0 text-[11px] text-slate-400 dark:text-slate-500">
              {act.createdAt || ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
