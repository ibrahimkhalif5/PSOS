export const CALENDAR_VIEWS = ['day', 'week', 'month', 'year']
export const CALENDAR_DAY_START_HOUR = 0
export const CALENDAR_DAY_END_HOUR = 24
export const CALENDAR_HOUR_HEIGHT = 56

export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function getDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function isSameDay(left, right) {
  return getDateKey(left) === getDateKey(right)
}

// One key per calendar
export function getCalendarKey(item) {
  return `${item.connectionId}:${item.calendarId}`
}

// One key per event
export function getEventKey(event) {
  return `${getCalendarKey(event)}:${event.id}`
}

export function parseCalendarDate(value) {
  if (!value) return null
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

export function parseEventDate(event, edge = 'start') {
  const value = event?.[edge]?.dateTime || event?.[edge]?.date || ''
  return parseCalendarDate(value)
}

export function findLinkedCalendarEvent(events, target) {
  if (!target?.id || !target.connectionId || !target.calendarId) return undefined
  return events.find(
    (event) =>
      event.id === target.id &&
      event.connectionId === target.connectionId &&
      event.calendarId === target.calendarId,
  )
}

export function isAllDayEvent(event) {
  return Boolean(event?.start?.date && !event?.start?.dateTime)
}

export function getEventDateRange(event) {
  const start = parseEventDate(event, 'start')
  if (!start) return null
  const end = parseEventDate(event, 'end') || new Date(start.getTime() + 60 * 60 * 1000)
  return { start, end }
}

export function eventOccursOnDate(event, date) {
  const range = getEventDateRange(event)
  if (!range) return false
  const dayStart = startOfDay(date)
  const nextDay = new Date(
    dayStart.getFullYear(),
    dayStart.getMonth(),
    dayStart.getDate() + 1,
  )
  if (isAllDayEvent(event)) return range.start < nextDay && range.end > dayStart
  return range.start < nextDay && range.end > dayStart
}

export function eventOccursWithinRange(event, rangeStart, rangeEnd) {
  const range = getEventDateRange(event)
  return Boolean(range && range.start < rangeEnd && range.end > rangeStart)
}

export function getEventsForDate(events, date) {
  return events.filter((event) => eventOccursOnDate(event, date))
}

export function getMonthGridDates(year, month) {
  const firstDay = new Date(year, month, 1)
  const gridStart = new Date(year, month, 1 - firstDay.getDay())
  return Array.from(
    { length: 42 },
    (_, index) =>
      new Date(
        gridStart.getFullYear(),
        gridStart.getMonth(),
        gridStart.getDate() + index,
      ),
  )
}

export function getWeekDates(date) {
  const sunday = startOfDay(date)
  sunday.setDate(sunday.getDate() - sunday.getDay())
  return Array.from(
    { length: 7 },
    (_, index) =>
      new Date(sunday.getFullYear(), sunday.getMonth(), sunday.getDate() + index),
  )
}

export function getVisibleDates(date, view) {
  if (view === 'day') return [startOfDay(date)]
  if (view === 'week') return getWeekDates(date)
  if (view === 'month') return getMonthGridDates(date.getFullYear(), date.getMonth())
  return Array.from({ length: 12 }, (_, month) => new Date(date.getFullYear(), month, 1))
}

export function moveCalendarDate(date, view, direction) {
  const moved = new Date(date)
  if (view === 'day') moved.setDate(moved.getDate() + direction)
  else if (view === 'week') moved.setDate(moved.getDate() + direction * 7)
  else if (view === 'month') {
    const preferredDay = moved.getDate()
    moved.setDate(1)
    moved.setMonth(moved.getMonth() + direction)
    moved.setDate(
      Math.min(
        preferredDay,
        new Date(moved.getFullYear(), moved.getMonth() + 1, 0).getDate(),
      ),
    )
  } else {
    const preferredDay = moved.getDate()
    moved.setFullYear(moved.getFullYear() + direction)
    if (moved.getDate() !== preferredDay) moved.setDate(0)
  }
  return moved
}

export function formatCalendarHeading(date, view, locale) {
  if (view === 'year')
    return new Intl.DateTimeFormat(locale, { year: 'numeric' }).format(date)
  if (view === 'month')
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
      date,
    )
  if (view === 'day')
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(date)
  const days = getWeekDates(date)
  const start = days[0]
  const end = days[6]
  const startMonth = new Intl.DateTimeFormat(locale, { month: 'short' }).format(start)
  const endMonth = new Intl.DateTimeFormat(locale, { month: 'short' }).format(end)
  const year = date.getFullYear()
  if (start.getFullYear() !== end.getFullYear())
    return `${startMonth} ${start.getDate()}, ${start.getFullYear()} – ${endMonth} ${end.getDate()}, ${end.getFullYear()}`
  if (start.getMonth() !== end.getMonth())
    return `${startMonth} ${start.getDate()} – ${endMonth} ${end.getDate()}, ${year}`
  return `${startMonth} ${start.getDate()}–${end.getDate()}, ${year}`
}

function minutesIntoDay(date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

function layoutOverlapColumns(segments) {
  const sorted = [...segments].sort(
    (a, b) => a.startMinute - b.startMinute || b.endMinute - a.endMinute,
  )
  const layouts = []
  let cluster = []
  let clusterEnd = -1

  function flushCluster() {
    if (!cluster.length) return
    const columnEnds = []
    for (const segment of cluster) {
      let column = columnEnds.findIndex((end) => end <= segment.startMinute)
      if (column < 0) column = columnEnds.length
      columnEnds[column] = segment.endMinute
      layouts.push({ ...segment, column, columns: 0 })
    }
    const totalColumns = columnEnds.length
    for (
      let index = layouts.length - cluster.length;
      index < layouts.length;
      index += 1
    ) {
      layouts[index].columns = totalColumns
    }
    cluster = []
    clusterEnd = -1
  }

  for (const segment of sorted) {
    if (cluster.length && segment.startMinute >= clusterEnd) flushCluster()
    cluster.push(segment)
    clusterEnd = Math.max(clusterEnd, segment.endMinute)
  }
  flushCluster()
  return layouts
}

export function getTimedEventLayouts(events, date) {
  const dayStart = startOfDay(date)
  const nextDay = new Date(
    dayStart.getFullYear(),
    dayStart.getMonth(),
    dayStart.getDate() + 1,
  )
  const segments = events.flatMap((event) => {
    if (isAllDayEvent(event)) return []
    const range = getEventDateRange(event)
    if (!range || range.start >= nextDay || range.end <= dayStart) return []
    const startMinute = Math.max(
      0,
      minutesIntoDay(range.start < dayStart ? dayStart : range.start),
    )
    const endMinute =
      range.end >= nextDay ? 24 * 60 : Math.min(24 * 60, minutesIntoDay(range.end))
    return [{ event, startMinute, endMinute: Math.max(startMinute + 15, endMinute) }]
  })
  return layoutOverlapColumns(segments)
}

export function formatEventTime(event, locale) {
  if (isAllDayEvent(event)) return 'All day'
  const range = getEventDateRange(event)
  if (!range) return 'Time unavailable'
  const formatter = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
  })
  return `${formatter.format(range.start)} – ${formatter.format(range.end)}`
}

// The same event saved in two calendars
function isSameEvent(left, right) {
  return (
    left.summary === right.summary &&
    left.start?.dateTime === right.start?.dateTime &&
    left.end?.dateTime === right.end?.dateTime
  )
}

// Find events at the same time
export function findOverlaps(events, dates, now = new Date()) {
  const keys = new Set()
  const groups = new Map()
  const firstDay = startOfDay(dates[0])
  const lastDay = startOfDay(dates[dates.length - 1])
  lastDay.setDate(lastDay.getDate() + 1)
  const timed = events
    .filter((event) => !isAllDayEvent(event))
    .map((event) => ({ event, range: getEventDateRange(event) }))
    .filter(({ range }) => range && range.start < lastDay && range.end > firstDay)
    .sort((left, right) => left.range.start - right.range.start)

  timed.forEach((first, index) => {
    for (const second of timed.slice(index + 1)) {
      if (second.range.start >= first.range.end) break
      const overlapStart = new Date(Math.max(second.range.start, firstDay))
      const overlapEnd = new Date(Math.min(first.range.end, second.range.end))
      if (overlapEnd <= overlapStart || overlapEnd <= now) continue
      if (isSameEvent(first.event, second.event)) continue
      keys.add(getEventKey(first.event))
      keys.add(getEventKey(second.event))

      // Put events of the same day together
      const day = getDateKey(overlapStart)
      const group = groups.get(day) || {
        date: startOfDay(overlapStart),
        start: overlapStart,
        events: [],
      }
      if (overlapStart < group.start) group.start = overlapStart
      for (const event of [first.event, second.event])
        if (!group.events.includes(event)) group.events.push(event)
      groups.set(day, group)
    }
  })
  const sorted = [...groups.values()].sort((left, right) => left.date - right.date)
  return { keys, groups: sorted, days: sorted.map((group) => group.date) }
}

// Open the day at 8 AM, or up to 6 AM for early events
export function getFirstHour(events, dates) {
  const hours = events
    .filter((event) => !isAllDayEvent(event))
    .map((event) => parseEventDate(event))
    .filter((start) => start && dates.some((date) => isSameDay(date, start)))
    .map((start) => start.getHours())
  return Math.max(6, Math.min(8, ...hours))
}

// How many calendar colours there are
export const CALENDAR_COLORS = 6

export function getEventColorIndex(event) {
  if (Number.isInteger(event.colorIndex)) return event.colorIndex
  const source = `${event.calendarId || ''}:${event.connectionId || ''}`
  let hash = 0
  for (let index = 0; index < source.length; index += 1)
    hash = (hash * 31 + source.charCodeAt(index)) | 0
  return ((hash % 4) + 4) % 4
}
