import { eventOccursOnDate, getEventDateRange, isAllDayEvent } from './calendarView'

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
})

export function getWeekDays(events, now = new Date()) {
  return Array.from({ length: 7 }, (_, offset) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
    return {
      date,
      key: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`,
      isToday: offset === 0,
      events: events.filter((event) => eventOccursOnDate(event, date)),
    }
  })
}

// Timed events come before all-day ones, because they are what a parent has to leave the house for.
export function getNextEvent(events, now = new Date()) {
  const upcoming = events.filter((event) => getEventDateRange(event)?.end > now)
  return upcoming.find((event) => !isAllDayEvent(event)) || upcoming[0] || null
}

export function describeEventTime(event) {
  if (isAllDayEvent(event)) return 'All day'
  const range = getEventDateRange(event)
  return range ? timeFormat.format(range.start) : ''
}

export function describeNextEvent(event, now = new Date()) {
  const range = getEventDateRange(event)
  if (!range) return ''
  const days = Math.round(
    (new Date(range.start.getFullYear(), range.start.getMonth(), range.start.getDate()) -
      new Date(now.getFullYear(), now.getMonth(), now.getDate())) /
      86400000,
  )
  const day =
    days <= 0
      ? 'Today'
      : days === 1
        ? 'Tomorrow'
        : new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(range.start)
  return isAllDayEvent(event)
    ? `${day}, all day`
    : `${day}, ${timeFormat.format(range.start)} to ${timeFormat.format(range.end)}`
}

export function getFamilyPeople(
  dashboard,
  presentation,
  members = [],
  coParentUser = null,
) {
  if (!dashboard?.household?.id) return []
  const isCoParent = dashboard.household.role === 'coparent'
  const joined =
    isCoParent || dashboard.household.coParent?.membershipStatus === 'accepted'
  return [
    { id: 'you', name: presentation.displayName || 'You', detail: 'You' },
    ...(joined
      ? [
          {
            id: 'coparent',
            name: coParentUser?.firstName || 'Co-parent',
            detail: 'Co-parent',
          },
        ]
      : []),
    ...members.map((member) => ({
      id: member.id,
      name: member.nickname || member.name,
      detail: member.relationship
        ? member.relationship[0].toUpperCase() + member.relationship.slice(1)
        : 'Family',
    })),
  ]
}
