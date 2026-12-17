const TONE_STYLES = {
  indigo: {
    iconWrap:
      'bg-indigo-50 text-indigo-600 ring-indigo-200/70 dark:bg-indigo-500/15 dark:text-indigo-300 dark:ring-indigo-500/25',
    badge:
      'bg-indigo-50/80 text-indigo-700 ring-1 ring-inset ring-indigo-200/60 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/25',
    topBar: 'from-indigo-500/80 to-violet-500/80',
  },
  violet: {
    iconWrap:
      'bg-violet-50 text-violet-600 ring-violet-200/70 dark:bg-violet-500/15 dark:text-violet-300 dark:ring-violet-500/25',
    badge:
      'bg-violet-50/80 text-violet-700 ring-1 ring-inset ring-violet-200/60 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/25',
    topBar: 'from-violet-500/80 to-fuchsia-500/80',
  },
  amber: {
    iconWrap:
      'bg-amber-50 text-amber-600 ring-amber-200/70 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/25',
    badge:
      'bg-amber-50/80 text-amber-700 ring-1 ring-inset ring-amber-200/60 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/25',
    topBar: 'from-amber-500/80 to-orange-500/80',
  },
  emerald: {
    iconWrap:
      'bg-emerald-50 text-emerald-600 ring-emerald-200/70 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/25',
    badge:
      'bg-emerald-50/80 text-emerald-700 ring-1 ring-inset ring-emerald-200/60 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/25',
    topBar: 'from-emerald-500/80 to-teal-500/80',
  },
}

/**
 * Reusable metric summary card for dashboard overview statistics.
 */
export function StatCard({ title, value, change, icon: Icon, tone = 'indigo' }) {
  const styles = TONE_STYLES[tone] || TONE_STYLES.indigo

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-slate-200/85 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md hover:shadow-indigo-500/5 dark:border-white/[0.08] dark:bg-[#0F1625] dark:hover:border-indigo-500/30">
      <div
        aria-hidden="true"
        className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r opacity-0 transition-opacity duration-200 group-hover:opacity-100 ${styles.topBar}`}
      />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
            {title}
          </p>
          <p className="tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            {value}
          </p>
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 transition-transform duration-200 group-hover:scale-105 ${styles.iconWrap}`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>

      {change && (
        <div className="mt-4 flex items-center">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${styles.badge}`}
          >
            {change}
          </span>
        </div>
      )}
    </div>
  )
}
