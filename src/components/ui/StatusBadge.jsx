const STATUS_STYLES = {
  Published:
    'bg-emerald-50 text-emerald-700 ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30',
  Approved:
    'bg-teal-50 text-teal-700 ring-teal-200/80 dark:bg-teal-500/15 dark:text-teal-300 dark:ring-teal-500/30',
  Scheduled:
    'bg-indigo-50 text-indigo-700 ring-indigo-200/80 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/30',
  'Ready to Publish':
    'bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200/80 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:ring-fuchsia-500/30',
  Publishing:
    'bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30',
  Failed:
    'bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
  'Pending Approval':
    'bg-amber-50 text-amber-700 ring-amber-200/80 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30',
  'Changes Requested':
    'bg-orange-50 text-orange-700 ring-orange-200/80 dark:bg-orange-500/15 dark:text-orange-300 dark:ring-orange-500/30',
  Rejected:
    'bg-rose-50 text-rose-700 ring-rose-200/80 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30',
  Draft:
    'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
}

const DOT_STYLES = {
  Published: 'bg-emerald-500 dark:bg-emerald-400',
  Approved: 'bg-teal-500 dark:bg-teal-400',
  Scheduled: 'bg-indigo-500 dark:bg-indigo-400',
  'Ready to Publish': 'bg-fuchsia-500 dark:bg-fuchsia-400',
  Publishing: 'bg-sky-500 dark:bg-sky-400',
  Failed: 'bg-rose-500 dark:bg-rose-400',
  'Pending Approval': 'bg-amber-500 dark:bg-amber-400',
  'Changes Requested': 'bg-orange-500 dark:bg-orange-400',
  Rejected: 'bg-rose-500 dark:bg-rose-400',
  Draft: 'bg-slate-400 dark:bg-slate-500',
}

/**
 * Reusable status badge pill for content workflow states.
 */
export function StatusBadge({ status }) {
  const badgeClass = STATUS_STYLES[status] || STATUS_STYLES.Draft
  const dotClass = DOT_STYLES[status] || DOT_STYLES.Draft

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      {status}
    </span>
  )
}
