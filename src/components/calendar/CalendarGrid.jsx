import { Calendar, Plus } from 'lucide-react'
import {
  formatDisplayTime,
  getMonthGridDays,
  getWeekDays,
  toLocalDateKey,
} from '../../services/dateUtils'
import { PLATFORM_CALENDAR_STYLES, PlatformIcon } from '../ui/PlatformIcon'
import { StatusBadge } from '../ui/StatusBadge'

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function CalendarEntryChip({ entry, compact, onSelect }) {
  const colorStyle =
    PLATFORM_CALENDAR_STYLES[entry.platform] ||
    'border-indigo-200 bg-indigo-50 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-100'

  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      className={`w-full rounded-xl border p-2 text-left transition-all ${colorStyle}`}
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
          <PlatformIcon platform={entry.platform} className="h-3.5 w-3.5 shrink-0" />
          <span>{entry.timeLabel}</span>
        </span>
        {!compact && (
          <span className="rounded-md bg-white/75 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
            {entry.status}
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-1 text-xs font-medium">{entry.title}</p>
      {compact ? (
        <span className="mt-1 inline-block text-[10px] font-semibold opacity-80">
          {entry.status}
        </span>
      ) : (
        <div className="mt-1.5">
          <StatusBadge status={entry.status} />
        </div>
      )}
    </button>
  )
}

function GoogleEventChip({ event, compact, onSelect }) {
  const timeLabel = event.allDay ? 'All day' : formatDisplayTime(event.start)

  return (
    <button
      type="button"
      onClick={() => onSelect(event)}
      className="w-full rounded-xl border border-slate-200/90 bg-slate-100/80 p-2 text-left text-slate-800 transition-colors hover:bg-slate-200/70 dark:border-slate-700/80 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
    >
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <Calendar className="h-3 w-3 shrink-0 text-indigo-500 dark:text-indigo-400" />
          <span>{timeLabel}</span>
        </span>
        {!compact && (
          <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-900/80 dark:text-slate-400">
            Google
          </span>
        )}
      </div>
      <p className="mt-1 line-clamp-1 text-xs font-medium">{event.title}</p>
    </button>
  )
}

/**
 * Renders Month or Week calendar grid showing MarketFlow scheduled posts and live Google Calendar events.
 */
export function CalendarGrid({
  anchorDate,
  viewMode,
  canManage = true,
  entriesByDate,
  googleEventsByDate,
  onSelectEntry,
  onSelectGoogleEvent,
  onScheduleForDate,
}) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const todayKey = toLocalDateKey(today)

  if (viewMode === 'week') {
    const weekDays = getWeekDays(anchorDate)
    return (
      <section className="grid grid-cols-1 gap-3 md:grid-cols-7">
        {weekDays.map((day) => {
          const dateKey = toLocalDateKey(day)
          const isToday = dateKey === todayKey
          const isPastDay = day.getTime() < today.getTime()
          const dayEntries = entriesByDate.get(dateKey) || []
          const dayGoogleEvents = googleEventsByDate?.get(dateKey) || []

          return (
            <div
              key={dateKey}
              className={[
                'flex min-h-[220px] flex-col rounded-2xl border bg-white p-3 shadow-xs dark:bg-[#0F1625]',
                isToday
                  ? 'border-indigo-400 ring-1 ring-indigo-500/25 dark:border-indigo-500'
                  : 'border-slate-200/85 dark:border-white/[0.08]',
              ].join(' ')}
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-white/[0.06]">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                    {WEEKDAY_LABELS[day.getDay()]}
                  </span>
                  <span
                    className={[
                      'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                      isToday
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-800 dark:text-slate-200',
                    ].join(' ')}
                  >
                    {day.getDate()}
                  </span>
                </div>
                {!isPastDay && canManage && (
                  <button
                    type="button"
                    onClick={() => onScheduleForDate(dateKey)}
                    aria-label={`Schedule content on ${dateKey}`}
                    title="Schedule on this day"
                    className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="mt-2.5 flex-1 space-y-2">
                {dayEntries.length === 0 && dayGoogleEvents.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-slate-400 dark:text-slate-600">
                    No events
                  </p>
                ) : (
                  <>
                    {dayEntries.map((entry) => (
                      <CalendarEntryChip
                        key={entry.content_id}
                        entry={entry}
                        compact={false}
                        onSelect={onSelectEntry}
                      />
                    ))}
                    {dayGoogleEvents.map((ev) => (
                      <GoogleEventChip
                        key={ev.id}
                        event={ev}
                        compact={false}
                        onSelect={onSelectGoogleEvent}
                      />
                    ))}
                  </>
                )}
              </div>
            </div>
          )
        })}
      </section>
    )
  }

  const monthDays = getMonthGridDays(anchorDate)
  const activeMonth = anchorDate.getMonth()

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/85 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-white/[0.08] dark:bg-[#0F1625]">
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-200/80 bg-slate-50/70 dark:border-white/[0.07] dark:bg-white/[0.02]">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="px-3 py-2.5 text-center text-xs font-semibold tracking-wide text-slate-500 uppercase dark:text-slate-400"
              >
                {label}
              </div>
            ))}
          </div>

          {/* Month Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-white/[0.06]">
            {monthDays.map((day) => {
              const dateKey = toLocalDateKey(day)
              const inCurrentMonth = day.getMonth() === activeMonth
              const isToday = dateKey === todayKey
              const isPastDay = day.getTime() < today.getTime()
              const dayEntries = entriesByDate.get(dateKey) || []
              const dayGoogleEvents = googleEventsByDate?.get(dateKey) || []

              return (
                <div
                  key={dateKey}
                  className={[
                    'group flex min-h-[126px] flex-col p-2 transition-colors',
                    inCurrentMonth
                      ? 'bg-white dark:bg-[#0F1625]'
                      : 'bg-slate-50/60 dark:bg-slate-950/40',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={[
                        'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold',
                        isToday
                          ? 'bg-indigo-600 text-white'
                          : inCurrentMonth
                            ? 'text-slate-800 dark:text-slate-200'
                            : 'text-slate-400 dark:text-slate-600',
                      ].join(' ')}
                    >
                      {day.getDate()}
                    </span>

                    {!isPastDay && canManage && (
                      <button
                        type="button"
                        onClick={() => onScheduleForDate(dateKey)}
                        aria-label={`Schedule content on ${dateKey}`}
                        title="Schedule on this day"
                        className="rounded-lg p-1 text-slate-400 opacity-0 transition-all group-hover:opacity-100 hover:bg-indigo-50 hover:text-indigo-600 focus:opacity-100 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="mt-1.5 space-y-1.5">
                    {dayEntries.map((entry) => (
                      <CalendarEntryChip
                        key={entry.content_id}
                        entry={entry}
                        compact
                        onSelect={onSelectEntry}
                      />
                    ))}
                    {dayGoogleEvents.map((ev) => (
                      <GoogleEventChip
                        key={ev.id}
                        event={ev}
                        compact
                        onSelect={onSelectGoogleEvent}
                      />
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </section>
  )
}
