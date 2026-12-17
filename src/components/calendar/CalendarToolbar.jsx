import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-react'
import { CHANNELS } from '../../data/briefOptions'
import { PlatformIcon } from '../ui/PlatformIcon'

/**
 * Header toolbar for Content Calendar navigation, Month/Week switching, platform legend, and scheduling.
 */
export function CalendarToolbar({
  rangeLabel,
  viewMode,
  approvedCount,
  onPrev,
  onNext,
  onToday,
  onViewModeChange,
  onOpenScheduleModal,
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200/85 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#0F1625]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Navigation & Range Title */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50/80 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <button
              type="button"
              onClick={onPrev}
              aria-label={viewMode === 'month' ? 'Previous month' : 'Previous week'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onToday}
              className="rounded-lg px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-white hover:text-indigo-600 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
            >
              Today
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label={viewMode === 'month' ? 'Next month' : 'Next week'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <h2 className="text-base font-semibold tracking-tight text-slate-900 sm:text-lg dark:text-white">
            {rangeLabel}
          </h2>
        </div>

        {/* Right: View Switcher & Schedule Button */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-end">
          <div
            className="inline-flex rounded-xl border border-slate-200 bg-slate-50/80 p-0.5 dark:border-white/[0.08] dark:bg-white/[0.03]"
            role="group"
            aria-label="Calendar view mode"
          >
            {['month', 'week'].map((mode) => {
              const active = viewMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onViewModeChange(mode)}
                  aria-pressed={active}
                  className={[
                    'rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition-all',
                    active
                      ? 'bg-white text-indigo-700 shadow-xs dark:bg-slate-800 dark:text-indigo-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200',
                  ].join(' ')}
                >
                  {mode}
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={onOpenScheduleModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/20 transition-all hover:from-indigo-500 hover:to-violet-500"
          >
            <CalendarPlus className="h-4 w-4" />
            Schedule Content
            {approvedCount > 0 && (
              <span className="tabular-nums ml-0.5 rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
                {approvedCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Platform Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-2.5 text-[11px] font-medium text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
        <span className="text-slate-400 dark:text-slate-500">Platforms:</span>
        {CHANNELS.map((channel) => (
          <span key={channel} className="inline-flex items-center gap-1.5">
            <PlatformIcon platform={channel} className="h-3.5 w-3.5" />
            <span>{channel}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
