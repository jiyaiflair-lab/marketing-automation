function getConfiguredDateFormat() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'MMM D, YYYY'
    const raw = window.localStorage.getItem('marketflow_settings_v1')
    if (!raw) return 'MMM D, YYYY'
    const parsed = JSON.parse(raw)
    return parsed?.workspace?.dateFormat || 'MMM D, YYYY'
  } catch {
    return 'MMM D, YYYY'
  }
}

/**
 * Formats a Date or ISO/local datetime string using the configured workspace dateFormat
 * (default: "Dec 16, 2026").
 */
export function formatDisplayDate(input = new Date(), formatOverride) {
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  const fmt = formatOverride || getConfiguredDateFormat()
  const year = date.getFullYear()
  const monthNum = String(date.getMonth() + 1).padStart(2, '0')
  const dayNum = String(date.getDate()).padStart(2, '0')

  if (fmt === 'YYYY-MM-DD') return `${year}-${monthNum}-${dayNum}`
  if (fmt === 'MM/DD/YYYY') return `${monthNum}/${dayNum}/${year}`
  if (fmt === 'DD/MM/YYYY') return `${dayNum}/${monthNum}/${year}`

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

/**
 * Formats a local datetime string ("YYYY-MM-DDTHH:mm") or ISO string into "10:00 AM".
 */
export function formatDisplayTime(input) {
  if (!input) return ''
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Formats a datetime string into "Dec 18, 2026 at 10:00 AM".
 */
export function formatDisplayDateTime(input) {
  if (!input) return ''
  const date = input instanceof Date ? input : new Date(input)
  if (Number.isNaN(date.getTime())) return ''
  return `${formatDisplayDate(date)} at ${formatDisplayTime(date)}`
}

/**
 * Converts a Date to "YYYY-MM-DD" in local time.
 */
export function toLocalDateKey(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Converts a Date to "YYYY-MM-DDTHH:mm" in local time for datetime-local inputs.
 */
export function toDateTimeLocalValue(date) {
  const dateKey = toLocalDateKey(date)
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${dateKey}T${h}:${min}`
}

/**
 * Returns a Date offset by `daysOffset` days at the given hour and minute in local time.
 */
export function buildRelativeFutureDateTime(daysOffset, hour = 10, minute = 0) {
  const target = new Date()
  target.setDate(target.getDate() + daysOffset)
  target.setHours(hour, minute, 0, 0)
  return toDateTimeLocalValue(target)
}

/**
 * Validates that a datetime-local string represents a valid future date and time.
 */
export function isFutureDateTime(value) {
  if (!value) return false
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return false
  return parsed.getTime() > Date.now()
}

/**
 * Splits a datetime string into { dateKey: 'YYYY-MM-DD', timeLabel: '10:00 AM' }.
 */
export function parseScheduledSlot(scheduledAt) {
  if (!scheduledAt) return null
  const parsed = new Date(scheduledAt)
  if (Number.isNaN(parsed.getTime())) return null
  return {
    dateKey: toLocalDateKey(parsed),
    timeLabel: formatDisplayTime(parsed),
    timestamp: parsed.getTime(),
  }
}

/**
 * Builds the 42-day (or 35-day) calendar grid starting on Sunday for the month containing `anchorDate`.
 */
export function getMonthGridDays(anchorDate) {
  const year = anchorDate.getFullYear()
  const month = anchorDate.getMonth()
  const firstOfMonth = new Date(year, month, 1)
  const lastOfMonth = new Date(year, month + 1, 0)

  const start = new Date(firstOfMonth)
  start.setDate(firstOfMonth.getDate() - firstOfMonth.getDay())

  const end = new Date(lastOfMonth)
  end.setDate(lastOfMonth.getDate() + (6 - lastOfMonth.getDay()))

  const days = []
  const cursor = new Date(start)
  while (cursor <= end) {
    days.push(new Date(cursor))
    cursor.setDate(cursor.getDate() + 1)
  }
  return days
}

/**
 * Builds the 7 days (Sunday-Saturday) for the week containing `anchorDate`.
 */
export function getWeekDays(anchorDate) {
  const start = new Date(anchorDate)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - start.getDay())

  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    return day
  })
}
