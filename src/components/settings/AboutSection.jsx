import { Info, Sparkles } from 'lucide-react'
import { SettingsSectionCard } from './SettingsSectionCard'

/**
 * About section displaying application identity, version, and operational status.
 */
export function AboutSection() {
  return (
    <SettingsSectionCard
      id="settings-about"
      icon={Info}
      title="About"
      description="Application metadata and current environment status."
    >
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-950/50">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              MarketFlow AI
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              SaaS marketing content management platform for campaign briefs, drafting, approvals,
              and scheduling.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            Version 1.4.0
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200/80 ring-inset dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400" />
            Operational
          </span>
        </div>
      </div>
    </SettingsSectionCard>
  )
}
