import { Link } from 'react-router-dom'
import {
  Calendar,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Settings2,
} from 'lucide-react'
import { CHANNELS } from '../../data/briefOptions'
import { PlatformIcon } from '../ui/PlatformIcon'

function statusDotClass(status) {
  if (status?.connected && !status?.expiringSoon) return 'bg-emerald-500'
  if (status?.needsReconnect || status?.expiringSoon) return 'bg-amber-500'
  return 'bg-slate-300 dark:bg-slate-600'
}

function statusPillLabel(name, status) {
  if (status?.connected) {
    if (status?.expiringSoon) return `${name}: Expiring (${status.daysUntilExpiry ?? 1}d)`
    return `${name}: Connected`
  }
  if (status?.needsReconnect) return `${name}: Reconnect`
  return `${name}: Not connected`
}

/**
 * Header toolbar for Content Calendar navigation, Month/Week switching, compact integration status pills, and scheduling.
 */
export function CalendarToolbar({
  rangeLabel,
  viewMode,
  approvedCount,
  canManage = true,
  gcalStatus,
  gcalLoading,
  linkedinStatus,
  gmailStatus,
  onPrev,
  onNext,
  onToday,
  onViewModeChange,
  onOpenScheduleModal,
  onRefreshGoogleEvents,
}) {
  const integrations = [
    { key: 'gcal', label: 'Calendar', status: gcalStatus },
    { key: 'linkedin', label: 'LinkedIn', status: linkedinStatus },
    { key: 'gmail', label: 'Gmail', status: gmailStatus },
  ]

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

          {canManage && (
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
          )}
        </div>
      </div>

      {/* Platform Legend & Compact Connected Account Status Pills */}
      <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 lg:flex-row lg:items-center lg:justify-between dark:border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          <span className="text-slate-400 dark:text-slate-500">Legend:</span>
          {CHANNELS.map((channel) => (
            <span key={channel} className="inline-flex items-center gap-1.5">
              <PlatformIcon platform={channel} className="h-3.5 w-3.5" />
              <span>{channel}</span>
            </span>
          ))}
          {gcalStatus?.connected && (
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span>Google Calendar</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {integrations.map((item) => (
            <Link
              key={item.key}
              to="/settings#settings-integrations"
              title="Manage connections in Settings"
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-slate-50/70 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-indigo-500/40"
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusDotClass(item.status)}`} />
              {statusPillLabel(item.label, item.status)}
            </Link>
          ))}

          {canManage && gcalStatus?.connected && (
            <button
              type="button"
              onClick={onRefreshGoogleEvents}
              disabled={gcalLoading}
              aria-label="Sync and refresh Google Calendar events"
              title="Sync & refresh Google Calendar events"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
            >
              {gcalLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
            </button>
          )}

          {canManage && (
            <Link
              to="/settings#settings-integrations"
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
            >
              <Settings2 className="h-3 w-3" />
              Manage
            </Link>
          )}
        </div>
      </div>
    </div>
  )
}
