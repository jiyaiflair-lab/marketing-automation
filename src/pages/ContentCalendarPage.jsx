import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarEntryModal } from '../components/calendar/CalendarEntryModal'
import { CalendarGrid } from '../components/calendar/CalendarGrid'
import { CalendarToolbar } from '../components/calendar/CalendarToolbar'
import { GoogleEventModal } from '../components/calendar/GoogleEventModal'
import { UpcomingScheduleList } from '../components/calendar/UpcomingScheduleList'
import { ScheduleModal } from '../components/ui/ScheduleModal'
import { useToast } from '../context/ToastContext'
import { useContentStore } from '../hooks/useContentStore'
import { useSettingsStore } from '../hooks/useSettingsStore'
import {
  cancelScheduleOnBackend,
  disconnectGoogleCalendar,
  fetchGoogleCalendarEvents,
  fetchGoogleCalendars,
  fetchGoogleCalendarStatus,
  getGoogleCalendarAuthUrl,
  scheduleContentOnBackend,
  selectGoogleCalendar,
  syncScheduledPostsToGoogle,
} from '../services/apiClient'
import { hydrateStoreFromBackend, upsertContent } from '../services/contentStore'
import {
  formatDisplayDateTime,
  getMonthGridDays,
  getWeekDays,
  parseScheduledSlot,
  toLocalDateKey,
} from '../services/dateUtils'

function getRangeLabel(anchorDate, viewMode) {
  if (viewMode === 'month') {
    return anchorDate.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    })
  }
  const days = getWeekDays(anchorDate)
  const first = days[0]
  const last = days[6]
  const sameMonth = first.getMonth() === last.getMonth()
  const startLabel = first.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
  const endLabel = last.toLocaleDateString('en-US', {
    month: sameMonth ? undefined : 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${startLabel} – ${endLabel}`
}

function getVisibleIsoRange(anchorDate, viewMode) {
  const days = viewMode === 'month' ? getMonthGridDays(anchorDate) : getWeekDays(anchorDate)
  const start = new Date(days[0])
  start.setHours(0, 0, 0, 0)
  const end = new Date(days[days.length - 1])
  end.setHours(23, 59, 59, 999)
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  }
}

/**
 * Content Calendar page with Month/Week views, live Google Calendar sync, scheduling, and Upcoming list.
 */
export function ContentCalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { showToast } = useToast()
  const { contents } = useContentStore()
  const { settings } = useSettingsStore()

  const [viewMode, setViewMode] = useState('month')
  const [anchorDate, setAnchorDate] = useState(() => new Date())
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [scheduleInitialDateKey, setScheduleInitialDateKey] = useState('')
  const [selectedEntryId, setSelectedEntryId] = useState(null)

  const [gcalStatus, setGcalStatus] = useState(null)
  const [gcalCalendars, setGcalCalendars] = useState([])
  const [googleEvents, setGoogleEvents] = useState([])
  const [gcalLoading, setGcalLoading] = useState(false)
  const [selectedGoogleEvent, setSelectedGoogleEvent] = useState(null)

  const loadGoogleEvents = useCallback(
    async (statusObj) => {
      const activeStatus = statusObj || gcalStatus
      if (!activeStatus?.connected) {
        setGoogleEvents([])
        return
      }
      setGcalLoading(true)
      try {
        const { startIso, endIso } = getVisibleIsoRange(anchorDate, viewMode)
        const events = await fetchGoogleCalendarEvents(startIso, endIso)
        setGoogleEvents(Array.isArray(events) ? events : [])
      } catch (error) {
        if (error?.status === 401) {
          setGcalStatus((prev) =>
            prev ? { ...prev, connected: false, needsReconnect: true } : prev
          )
        }
        showToast({
          title: 'Google Calendar sync issue',
          description: error?.message || 'Unable to load events from Google Calendar.',
          type: 'error',
        })
      } finally {
        setGcalLoading(false)
      }
    },
    [anchorDate, viewMode, gcalStatus, showToast]
  )

  const loadGoogleConnection = useCallback(async () => {
    try {
      const statusData = await fetchGoogleCalendarStatus()
      setGcalStatus(statusData)
      if (statusData.connected) {
        const tz = settings.workspace?.timeZone || 'UTC'
        const syncRes = await syncScheduledPostsToGoogle(tz).catch(() => ({ syncedCount: 0 }))
        if (syncRes?.syncedCount > 0) {
          await hydrateStoreFromBackend()
          showToast({
            title: 'Synced scheduled posts',
            description: `Pushed ${syncRes.syncedCount} scheduled ${
              syncRes.syncedCount === 1 ? 'post' : 'posts'
            } to Google Calendar.`,
            type: 'success',
          })
        }
        const [cals] = await Promise.all([
          fetchGoogleCalendars().catch(() => []),
          loadGoogleEvents(statusData),
        ])
        setGcalCalendars(Array.isArray(cals) ? cals : [])
      } else {
        setGcalCalendars([])
        setGoogleEvents([])
      }
    } catch {
      // Backend offline or unconfigured
    }
  }, [loadGoogleEvents, settings.workspace?.timeZone, showToast])

  // Handle OAuth callback query flags
  useEffect(() => {
    const gcalFlag = searchParams.get('gcal')
    const gcalError = searchParams.get('gcal_error')
    if (gcalFlag === 'connected') {
      showToast({
        title: 'Google Calendar connected',
        description: 'Live events and two-way scheduling sync are now active.',
        type: 'success',
      })
      setSearchParams({}, { replace: true })
    } else if (gcalError) {
      showToast({
        title: 'Google connection failed',
        description: gcalError,
        type: 'error',
      })
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams, showToast])

  useEffect(() => {
    loadGoogleConnection()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reload live Google events when Month/Week or date range changes
  useEffect(() => {
    if (gcalStatus?.connected) {
      loadGoogleEvents(gcalStatus)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorDate, viewMode])

  const approvedItems = useMemo(
    () => contents.filter((item) => item.status === 'Approved'),
    [contents]
  )

  const scheduledEntries = useMemo(() => {
    return contents
      .filter((item) => item.status === 'Scheduled' && item.scheduledAt)
      .map((item) => {
        const slot = parseScheduledSlot(item.scheduledAt)
        return slot ? { ...item, ...slot } : null
      })
      .filter(Boolean)
      .sort((a, b) => a.timestamp - b.timestamp)
  }, [contents])

  const scheduledContentIdSet = useMemo(
    () => new Set(scheduledEntries.map((item) => item.content_id)),
    [scheduledEntries]
  )

  const entriesByDate = useMemo(() => {
    const map = new Map()
    scheduledEntries.forEach((entry) => {
      const list = map.get(entry.dateKey) || []
      list.push(entry)
      map.set(entry.dateKey, list)
    })
    return map
  }, [scheduledEntries])

  const googleEventsByDate = useMemo(() => {
    const map = new Map()
    googleEvents.forEach((ev) => {
      // Avoid duplicating MarketFlow-managed events already rendered as Scheduled chips
      if (ev.managedContentId && scheduledContentIdSet.has(ev.managedContentId)) {
        return
      }
      const dateKey = ev.allDay
        ? String(ev.start).slice(0, 10)
        : toLocalDateKey(new Date(ev.start))
      if (!dateKey || dateKey.includes('NaN')) return
      const list = map.get(dateKey) || []
      list.push(ev)
      map.set(dateKey, list)
    })
    return map
  }, [googleEvents, scheduledContentIdSet])

  const selectedEntry = useMemo(
    () => scheduledEntries.find((item) => item.content_id === selectedEntryId) || null,
    [scheduledEntries, selectedEntryId]
  )

  const handlePrev = () => {
    setAnchorDate((prev) => {
      const next = new Date(prev)
      if (viewMode === 'month') {
        next.setMonth(next.getMonth() - 1)
      } else {
        next.setDate(next.getDate() - 7)
      }
      return next
    })
  }

  const handleNext = () => {
    setAnchorDate((prev) => {
      const next = new Date(prev)
      if (viewMode === 'month') {
        next.setMonth(next.getMonth() + 1)
      } else {
        next.setDate(next.getDate() + 7)
      }
      return next
    })
  }

  const handleToday = () => {
    setAnchorDate(new Date())
  }

  const handleConnectGoogle = async () => {
    setGcalLoading(true)
    try {
      const redirectUrl = `${window.location.origin}/calendar`
      const { authUrl } = await getGoogleCalendarAuthUrl(redirectUrl)
      window.location.assign(authUrl)
    } catch (error) {
      setGcalLoading(false)
      showToast({
        title: 'Cannot start Google sign-in',
        description: error?.message || 'Check your Google OAuth settings in backend/.env.',
        type: 'error',
      })
    }
  }

  const handleDisconnectGoogle = async () => {
    try {
      const nextStatus = await disconnectGoogleCalendar()
      setGcalStatus(nextStatus)
      setGcalCalendars([])
      setGoogleEvents([])
      showToast({
        title: 'Google Calendar disconnected',
        description: 'Your scheduled MarketFlow posts remain saved in PostgreSQL.',
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Disconnect failed',
        description: error?.message || 'Unable to disconnect Google Calendar.',
        type: 'error',
      })
    }
  }

  const handleSelectGoogleCalendar = async (calendarId, calendarName) => {
    try {
      const nextStatus = await selectGoogleCalendar(calendarId, calendarName)
      setGcalStatus(nextStatus)
      await hydrateStoreFromBackend()
      await loadGoogleEvents(nextStatus)
      showToast({
        title: 'Synced calendar updated',
        description: `Now viewing and scheduling on "${nextStatus.selectedCalendarName}".`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Calendar switch failed',
        description: error?.message || 'Unable to switch synced Google Calendar.',
        type: 'error',
      })
    }
  }

  const actorName = settings.profile?.name?.trim() || 'Maya Lin'
  const timeZone = settings.workspace?.timeZone || 'UTC'

  const handleScheduleNew = async (contentId, scheduledAt) => {
    try {
      const updated = await scheduleContentOnBackend(contentId, {
        scheduledAt,
        timeZone,
        actor: actorName,
      })
      upsertContent(updated, { syncBackend: false })
      setScheduleModalOpen(false)
      setScheduleInitialDateKey('')
      if (gcalStatus?.connected) {
        loadGoogleEvents(gcalStatus)
      }
      showToast({
        title: 'Post scheduled',
        description: updated.googleEventId
          ? `"${updated.title}" scheduled for ${formatDisplayDateTime(scheduledAt)} and added to Google Calendar.`
          : `"${updated.title}" scheduled for ${formatDisplayDateTime(scheduledAt)}.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Scheduling failed',
        description: error?.message || 'Unable to schedule content.',
        type: 'error',
      })
    }
  }

  const handleReschedule = async (contentId, scheduledAt) => {
    try {
      const updated = await scheduleContentOnBackend(contentId, {
        scheduledAt,
        timeZone,
        actor: actorName,
      })
      upsertContent(updated, { syncBackend: false })
      setSelectedEntryId(null)
      if (gcalStatus?.connected) {
        loadGoogleEvents(gcalStatus)
      }
      showToast({
        title: 'Post rescheduled',
        description: updated.googleEventId
          ? `"${updated.title}" moved to ${formatDisplayDateTime(scheduledAt)} in Google Calendar.`
          : `"${updated.title}" moved to ${formatDisplayDateTime(scheduledAt)}.`,
        type: 'success',
      })
    } catch (error) {
      showToast({
        title: 'Reschedule failed',
        description: error?.message || 'Unable to reschedule content.',
        type: 'error',
      })
    }
  }

  const handleCancelSchedule = async (contentId) => {
    try {
      const updated = await cancelScheduleOnBackend(contentId, actorName)
      upsertContent(updated, { syncBackend: false })
      setSelectedEntryId(null)
      if (gcalStatus?.connected) {
        loadGoogleEvents(gcalStatus)
      }
      showToast({
        title: 'Schedule cancelled',
        description: `"${updated.title}" returned to Approved status.`,
        type: 'info',
      })
    } catch (error) {
      showToast({
        title: 'Cancellation failed',
        description: error?.message || 'Unable to cancel scheduled post.',
        type: 'error',
      })
    }
  }

  return (
    <div className="space-y-6">
      <CalendarToolbar
        rangeLabel={getRangeLabel(anchorDate, viewMode)}
        viewMode={viewMode}
        approvedCount={approvedItems.length}
        gcalStatus={gcalStatus}
        gcalCalendars={gcalCalendars}
        gcalLoading={gcalLoading}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        onViewModeChange={setViewMode}
        onOpenScheduleModal={() => {
          setScheduleInitialDateKey('')
          setScheduleModalOpen(true)
        }}
        onConnectGoogle={handleConnectGoogle}
        onDisconnectGoogle={handleDisconnectGoogle}
        onSelectGoogleCalendar={handleSelectGoogleCalendar}
        onRefreshGoogleEvents={async () => {
          const syncRes = await syncScheduledPostsToGoogle(timeZone).catch(() => ({ syncedCount: 0 }))
          if (syncRes?.syncedCount > 0) {
            await hydrateStoreFromBackend()
          }
          await loadGoogleEvents(gcalStatus)
        }}
      />

      <CalendarGrid
        anchorDate={anchorDate}
        viewMode={viewMode}
        entriesByDate={entriesByDate}
        googleEventsByDate={googleEventsByDate}
        onSelectEntry={(entry) => setSelectedEntryId(entry.content_id)}
        onSelectGoogleEvent={setSelectedGoogleEvent}
        onScheduleForDate={(dateKey) => {
          setScheduleInitialDateKey(dateKey)
          setScheduleModalOpen(true)
        }}
      />

      <UpcomingScheduleList
        items={scheduledEntries}
        onSelectEntry={(entry) => setSelectedEntryId(entry.content_id)}
      />

      <ScheduleModal
        isOpen={scheduleModalOpen}
        approvedItems={approvedItems}
        initialDateKey={scheduleInitialDateKey}
        onSchedule={handleScheduleNew}
        onClose={() => {
          setScheduleModalOpen(false)
          setScheduleInitialDateKey('')
        }}
      />

      <CalendarEntryModal
        entry={selectedEntry}
        onClose={() => setSelectedEntryId(null)}
        onReschedule={handleReschedule}
        onCancelSchedule={handleCancelSchedule}
      />

      <GoogleEventModal
        event={selectedGoogleEvent}
        onClose={() => setSelectedGoogleEvent(null)}
      />
    </div>
  )
}
