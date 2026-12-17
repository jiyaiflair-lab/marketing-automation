/**
 * Simple title placeholder page for secondary sections.
 */
export function PlaceholderPage({ title }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300/90 bg-white/70 px-6 py-16 text-center dark:border-slate-800 dark:bg-slate-900/60">
      <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{title}</h2>
      <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
        This section is a placeholder for {title}.
      </p>
    </div>
  )
}
