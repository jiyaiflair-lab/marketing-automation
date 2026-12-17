import { useMemo, useState } from 'react'
import { CalendarEntryModal } from '../components/calendar/CalendarEntryModal'
import { CalendarGrid } from '../components/calendar/CalendarGrid'
import { CalendarToolbar } from '../components/calendar/CalendarToolbar'
import { UpcomingScheduleList } from '../components/calendar/UpcomingScheduleList'
import { ScheduleModal } from '../components/ui/ScheduleModal'
import { useToast } from '../context/ToastContext'
import { useContentStore } from '../hooks/useContentStore'
import { cancelContentSchedule, scheduleContent } from '../services/contentStore'
import {
  formatDisplayDateTime,
  getWeekDays,
  parseScheduledSlot,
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

/**
 * Content Calendar page with Month/Week views, scheduling, rescheduling, cancellation, and Upcoming list.
 */
export function ContentCalendarPage() {
  const { showToast } = useToast()
  const { contents } = useContentStore()

  const [viewMode, setViewMode] = useState('month')
  const [anchorDate, setAnchorDate] = useState(() => new Date())
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false)
  const [scheduleInitialDateKey, setScheduleInitialDateKey] = useState('')
  const [selectedEntryId, setSelectedEntryId] = useState(null)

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

  const entriesByDate = useMemo(() => {
    const map = new Map()
    scheduledEntries.forEach((entry) => {
      const list = map.get(entry.dateKey) || []
      list.push(entry)
      map.set(entry.dateKey, list)
    })
    return map
  }, [scheduledEntries])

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

  const handleScheduleNew = (contentId, scheduledAt) => {
    const updated = scheduleContent(contentId, scheduledAt)
    if (updated) {
      showToast({
        title: 'Post scheduled',
        description: `"${updated.title}" scheduled for ${formatDisplayDateTime(scheduledAt)}.`,
        type: 'success',
      })
    }
    setScheduleModalOpen(false)
    setScheduleInitialDateKey('')
  }

  const handleReschedule = (contentId, scheduledAt) => {
    const updated = scheduleContent(contentId, scheduledAt)
    if (updated) {
      showToast({
        title: 'Post rescheduled',
        description: `"${updated.title}" moved to ${formatDisplayDateTime(scheduledAt)}.`,
        type: 'success',
      })
    }
    setSelectedEntryId(null)
  }

  const handleCancelSchedule = (contentId) => {
    const updated = cancelContentSchedule(contentId)
    if (updated) {
      showToast({
        title: 'Schedule cancelled',
        description: `"${updated.title}" returned to Approved status.`,
        type: 'info',
      })
    }
    setSelectedEntryId(null)
  }

  return (
    <div className="space-y-6">
      <CalendarToolbar
        rangeLabel={getRangeLabel(anchorDate, viewMode)}
        viewMode={viewMode}
        approvedCount={approvedItems.length}
        onPrev={handlePrev}
        onNext={handleNext}
        onToday={handleToday}
        onViewModeChange={setViewMode}
        onOpenScheduleModal={() => {
          setScheduleInitialDateKey('')
          setScheduleModalOpen(true)
        }}
      />

      <CalendarGrid
        anchorDate={anchorDate}
        viewMode={viewMode}
        entriesByDate={entriesByDate}
        onSelectEntry={(entry) => setSelectedEntryId(entry.content_id)}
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
    </div>
  )
}
