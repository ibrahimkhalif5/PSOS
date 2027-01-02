import { isAllDayEvent, parseEventDate } from './calendarView'

function getFamilyMemberCount(dashboard) {
  const count = dashboard?.household?.familyMemberCount
  return Number.isSafeInteger(count) && count >= 0 ? count : 0
}

function getEventCountLabel(calendarState) {
  if (
    calendarState.status === 'loading' ||
    calendarState.status === 'error' ||
    calendarState.status === 'not-connected' ||
    calendarState.status === 'reconnect-required' ||
    calendarState.status === 'no-calendars'
  )
    return '—'
  if (calendarState.status === 'no-events') return '0'
  if (calendarState.status !== 'events') return '—'
  return `${calendarState.events.length}${calendarState.hasMore ? '+' : ''}`
}

function formatProviderDate(value, timeZone, options) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  try {
    return new Intl.DateTimeFormat(undefined, {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    }).format(date)
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(date)
  }
}

export function formatFamilyInsightsEventDate(event) {
  if (event?.start?.dateTime) {
    return (
      formatProviderDate(event.start.dateTime, event.start.timeZone, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }) || 'Date unavailable'
    )
  }
  const date = parseEventDate(event)
  return date
    ? new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }).format(date)
    : 'Date unavailable'
}

export function formatFamilyInsightsEventTime(event) {
  if (isAllDayEvent(event)) return 'All day'
  const start = event?.start?.dateTime
  const end = event?.end?.dateTime
  if (!start || !end) return 'Time unavailable'
  const startTime = formatProviderDate(start, event.start.timeZone, {
    hour: 'numeric',
    minute: '2-digit',
  })
  const endTime = formatProviderDate(end, event.end.timeZone || event.start.timeZone, {
    hour: 'numeric',
    minute: '2-digit',
  })
  return startTime && endTime ? `${startTime} - ${endTime}` : 'Time unavailable'
}

export function getFamilyInsightsSummary(dashboard, calendarState) {
  const hasHousehold = Boolean(dashboard?.household?.id)
  const familyMemberCount = getFamilyMemberCount(dashboard)

  if (calendarState.status === 'loading') {
    return 'Your household and selected calendar data are being gathered for this weekly snapshot.'
  }
  if (calendarState.status === 'error') {
    return 'Your household overview is ready, but calendar events could not be loaded right now.'
  }

  if (calendarState.status === 'events') {
    const count = getEventCountLabel(calendarState)
    const eventSummary = `${count} upcoming calendar event${calendarState.events.length === 1 && !calendarState.hasMore ? '' : 's'}`
    if (!hasHousehold) {
      return `Your selected calendars have ${eventSummary} in the next seven days. Create or join a household to add family context.`
    }
    return `Your selected calendars have ${eventSummary} in the next seven days.${familyMemberCount > 0 ? ` Your household also has ${familyMemberCount} family profile${familyMemberCount === 1 ? '' : 's'}.` : ' Add family members to make your household overview more complete.'}`
  }

  if (!hasHousehold) {
    return 'Create or join a household to add family context. Connect a calendar to include upcoming events in your snapshot.'
  }
  if (calendarState.status === 'not-connected') {
    return 'Connect Google Calendar to include upcoming events in your weekly snapshot.'
  }
  if (calendarState.status === 'reconnect-required') {
    return 'Reconnect Google Calendar to refresh events for your weekly snapshot.'
  }
  if (calendarState.status === 'no-calendars') {
    return 'Choose a calendar to include its upcoming events in your weekly snapshot.'
  }

  return `No events are scheduled in your selected calendars over the next seven days.${familyMemberCount === 0 ? ' Add family members to keep your household details up to date.' : ''}`
}

export function getFamilyInsightsActions(dashboard, calendarState) {
  const actions = []
  const household = dashboard?.household
  const familyMemberCount = getFamilyMemberCount(dashboard)

  if (!household?.id) {
    actions.push({
      title: 'Create or join a household',
      detail: 'Add household context to your family space.',
      to: '/parent/family',
      icon: 'household',
    })
  } else if (familyMemberCount === 0) {
    actions.push({
      title: 'Add family members',
      detail: 'Keep important family details together.',
      to: '/parent/family',
      icon: 'family',
    })
  }

  if (calendarState.status === 'not-connected') {
    actions.push({
      title: 'Connect Google Calendar',
      detail: 'Include upcoming dates from a calendar you select.',
      to: '/parent/accounts',
      icon: 'calendar',
    })
  } else if (calendarState.status === 'no-calendars') {
    actions.push({
      title: 'Choose calendars',
      detail: 'Select which connected calendars appear here.',
      to: '/parent/accounts',
      icon: 'calendar',
    })
  } else if (calendarState.status === 'reconnect-required') {
    actions.push({
      title: 'Reconnect Google Calendar',
      detail: 'Restore access to your selected calendar.',
      to: '/parent/accounts',
      icon: 'calendar',
    })
  } else {
    actions.push({
      title: 'Review your calendar',
      detail: 'Open your calendar to review or manage events.',
      to: '/parent/calendar',
      icon: 'calendar',
    })
  }

  return actions.slice(0, 2)
}

export function getFamilyInsightsMetrics(dashboard, calendarState) {
  return [
    {
      id: 'events',
      label: 'Upcoming events',
      value: getEventCountLabel(calendarState),
      detail: 'Next 7 days',
    },
    {
      id: 'family',
      label: 'Family profiles',
      value: dashboard?.household?.id ? String(getFamilyMemberCount(dashboard)) : '—',
      detail: dashboard?.household?.id ? 'In your household' : 'Set up a household',
    },
    {
      id: 'tasks',
      label: 'Shared tasks',
      value: 'Coming soon',
      detail: 'In your Action Centre',
    },
  ]
}
