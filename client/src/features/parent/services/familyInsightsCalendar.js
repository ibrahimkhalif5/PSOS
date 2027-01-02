import { getCalendarEvents, listCalendarConnections } from './calendarService'
import { parseEventDate } from './calendarView'

export const FAMILY_INSIGHTS_WINDOW_DAYS = 7
export const FAMILY_INSIGHTS_PAGE_SIZE = 10

const dayInMilliseconds = 24 * 60 * 60 * 1000

function getCalendarInsightsErrorMessage(error) {
  if (error?.status === 401) {
    return 'Your ParentsOS session expired. Sign in again to load calendar insights.'
  }
  if (error?.code === 'CALENDAR_RECONNECT_REQUIRED') {
    return 'Reconnect Google Calendar to refresh upcoming dates.'
  }
  if (
    error?.code === 'CALENDAR_NOT_SELECTED' ||
    error?.code === 'CALENDAR_CONNECTION_NOT_FOUND'
  ) {
    return 'Review your selected calendars in Connected Accounts.'
  }
  if (error?.code === 'CALENDAR_INTEGRATION_NOT_CONFIGURED') {
    return 'Google Calendar is temporarily unavailable.'
  }
  if (error?.status === undefined) {
    return 'We could not connect to ParentsOS. Check your connection and try again.'
  }
  return 'Calendar events could not be loaded right now. Please try again.'
}

export async function loadFamilyInsightsCalendar({
  listConnections = listCalendarConnections,
  getEvents = getCalendarEvents,
  now = new Date(),
} = {}) {
  try {
    const connections = await listConnections()
    if (connections.length === 0) {
      return { status: 'not-connected', events: [], hasMore: false }
    }

    const connected = connections.filter(
      (connection) => connection.status === 'connected',
    )
    if (connected.length === 0) {
      return {
        status: connections.some(
          (connection) => connection.status === 'reconnect_required',
        )
          ? 'reconnect-required'
          : 'not-connected',
        events: [],
        hasMore: false,
      }
    }

    const selectedCalendars = connected.flatMap((connection) =>
      (connection.selectedCalendarIds || []).map((calendarId) => ({
        connection,
        calendarId,
      })),
    )
    if (selectedCalendars.length === 0) {
      return { status: 'no-calendars', events: [], hasMore: false }
    }

    const timeMin = now.toISOString()
    const timeMax = new Date(
      now.getTime() + FAMILY_INSIGHTS_WINDOW_DAYS * dayInMilliseconds,
    ).toISOString()
    const results = await Promise.allSettled(
      selectedCalendars.map(async ({ connection, calendarId }) => {
        const page = await getEvents(connection.id, calendarId, {
          maxResults: FAMILY_INSIGHTS_PAGE_SIZE,
          timeMin,
          timeMax,
        })
        return {
          connectionId: connection.id,
          accountEmail: connection.email,
          calendarId,
          canWriteEvents: connection.canWriteEvents,
          nextPageToken: page.nextPageToken || '',
          events: page.events.map((event) => ({
            ...event,
            connectionId: connection.id,
            accountEmail: connection.email,
            calendarId,
            canWriteEvents: connection.canWriteEvents,
          })),
        }
      }),
    )

    const fulfilled = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => result.value)
    const events = fulfilled
      .flatMap((page) => page.events)
      .filter((event) => event.status !== 'cancelled')
      .sort(
        (left, right) =>
          (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER),
      )
    const failedRequests = results.filter((result) => result.status === 'rejected')
    const hasMore =
      failedRequests.length > 0 || fulfilled.some((page) => Boolean(page.nextPageToken))

    if (events.length === 0 && failedRequests.length > 0) {
      return {
        status: 'error',
        events: [],
        hasMore: false,
        message: getCalendarInsightsErrorMessage(failedRequests[0].reason),
      }
    }
    if (events.length === 0) {
      return { status: 'no-events', events: [], hasMore: false }
    }

    return {
      status: 'events',
      events,
      hasMore,
      ...(failedRequests.length > 0
        ? { message: 'Some selected calendars could not be loaded.' }
        : {}),
    }
  } catch (error) {
    return {
      status: 'error',
      events: [],
      hasMore: false,
      message: getCalendarInsightsErrorMessage(error),
    }
  }
}
