import {
  AlertTriangle,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Link2Off,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { CHANNELS } from '../../data/briefOptions'
import { PlatformIcon } from '../ui/PlatformIcon'

/**
 * Header toolbar for Content Calendar navigation, Month/Week switching, Google Calendar OAuth sync, and scheduling.
 */
export function CalendarToolbar({
  rangeLabel,
  viewMode,
  approvedCount,
  canManage = true,
  gcalStatus,
  gcalCalendars,
  gcalLoading,
  linkedinStatus,
  linkedinLoading,
  onPrev,
  onNext,
  onToday,
  onViewModeChange,
  onOpenScheduleModal,
  onConnectGoogle,
  onDisconnectGoogle,
  onSelectGoogleCalendar,
  onRefreshGoogleEvents,
  onConnectLinkedIn,
  onDisconnectLinkedIn,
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

      {/* Google Calendar Connection & Platform Legend */}
      <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-3 lg:flex-row lg:items-center lg:justify-between dark:border-white/[0.06]">
        {/* Platform Legend */}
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

        {/* LinkedIn & Google Calendar OAuth Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {!canManage ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={[
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset',
                  linkedinStatus?.connected
                    ? 'bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30'
                    : 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
                ].join(' ')}
              >
                <PlatformIcon platform="LinkedIn" className="h-3 w-3" />
                {linkedinStatus?.connected
                  ? `LinkedIn: ${linkedinStatus.memberName || 'Connected'}`
                  : 'LinkedIn: Not connected'}
              </span>
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                Approver access required to schedule & connect accounts
              </span>
            </div>
          ) : (
            <>
              {linkedinStatus?.connected ? (
                <div className="inline-flex items-center gap-1.5">
                  <span
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ring-1 ring-inset',
                      linkedinStatus.expiringSoon
                        ? 'bg-amber-50 text-amber-800 ring-amber-200/90 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-500/30'
                        : 'bg-sky-50 text-sky-700 ring-sky-200/80 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-500/30',
                    ].join(' ')}
                  >
                    {linkedinStatus.expiringSoon ? (
                      <AlertTriangle className="h-3 w-3" />
                    ) : (
                      <PlatformIcon platform="LinkedIn" className="h-3 w-3" />
                    )}
                    LinkedIn: {linkedinStatus.memberName || 'Connected'}
                    {linkedinStatus.expiringSoon &&
                      ` · Expires in ${linkedinStatus.daysUntilExpiry ?? 1}d`}
                  </span>
                  {linkedinStatus.expiringSoon && (
                    <button
                      type="button"
                      onClick={onConnectLinkedIn}
                      disabled={linkedinLoading}
                      className="inline-flex h-7 items-center rounded-lg bg-amber-600 px-2 text-[11px] font-semibold text-white transition-colors hover:bg-amber-500 disabled:opacity-50"
                    >
                      Reconnect
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDisconnectLinkedIn}
                    disabled={linkedinLoading}
                    title="Disconnect LinkedIn"
                    aria-label="Disconnect LinkedIn"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Link2Off className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onConnectLinkedIn}
                  disabled={linkedinLoading}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-1.5 text-xs font-semibold text-sky-800 shadow-xs transition-colors hover:bg-sky-100/80 disabled:opacity-60 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300 dark:hover:bg-sky-500/20"
                >
                  {linkedinLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <PlatformIcon platform="LinkedIn" className="h-3.5 w-3.5" />
                  )}
                  {linkedinStatus?.needsReconnect ? 'Reconnect LinkedIn' : 'Connect LinkedIn'}
                </button>
              )}

              {gcalStatus?.connected ? (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30">
                    <CheckCircle2 className="h-3 w-3" />
                    {gcalStatus.accountEmail || 'Google Calendar connected'}
                  </span>

                  {gcalCalendars.length > 0 && (
                    <select
                      aria-label="Select synced Google Calendar"
                      value={gcalStatus.selectedCalendarId || 'primary'}
                      onChange={(e) => {
                        const chosen = gcalCalendars.find((c) => c.id === e.target.value)
                        onSelectGoogleCalendar(e.target.value, chosen?.summary || e.target.value)
                      }}
                      className="h-8 max-w-[200px] rounded-xl border border-slate-200 bg-slate-50/80 px-2.5 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200"
                    >
                      {gcalCalendars.map((cal) => (
                        <option key={cal.id} value={cal.id}>
                          {cal.primary ? `${cal.summary} (Primary)` : cal.summary}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={onRefreshGoogleEvents}
                    disabled={gcalLoading}
                    aria-label="Refresh Google Calendar events"
                    title="Refresh Google Calendar events"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/[0.08]"
                  >
                    {gcalLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onDisconnectGoogle}
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-300 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Link2Off className="h-3.5 w-3.5" />
                    Disconnect
                  </button>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {gcalStatus && !gcalStatus.configured && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400">
                      Add Google OAuth credentials in backend/.env to connect
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={onConnectGoogle}
                    disabled={gcalLoading}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08]"
                  >
                    {gcalLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Calendar className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    )}
                    {gcalStatus?.needsReconnect
                      ? 'Reconnect Google Calendar'
                      : 'Connect Google Calendar'}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
