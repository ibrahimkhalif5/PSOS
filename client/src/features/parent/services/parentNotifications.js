// Everything the bell can tell a parent
import { getCalendarEvents } from './calendarService'
import {
  findOverlaps,
  getDateKey,
  getEventDateRange,
  getEventKey,
  isAllDayEvent,
} from './calendarView'
import { getDashboardData } from './dashboardService'
import { loadFamilyInsightsCalendar } from './familyInsightsCalendar'
import { getHouseholdInvitationStatus } from './invitationService'

const DAY = 24 * 60 * 60 * 1000
const NEWS_DAYS = 14
const MAX_COMING_UP = 3

const googleAccounts = [
  ['gmail', 'Gmail', 'Reconnect to get new emails'],
  ['calendar', 'Google Calendar', 'Reconnect to see your events'],
]

function eventName(event) {
  return event.summary?.trim() || 'Untitled event'
}

function addDays(date, days) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
}

function dayName(date, now) {
  if (getDateKey(date) === getDateKey(now)) return 'Today'
  if (getDateKey(date) === getDateKey(addDays(now, 1))) return 'Tomorrow'
  return new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)
}

function timeName(date) {
  return new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(date)
}

function calendarLink(date) {
  return { to: '/parent/calendar', state: { calendarDate: getDateKey(date) } }
}

// For example "10 hours ago"
export function timeAgo(value, now = new Date()) {
  const minutes = Math.floor((now - new Date(value)) / 60000)
  const words = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return words.format(-minutes, 'minute')
  if (minutes < 24 * 60) return words.format(-Math.floor(minutes / 60), 'hour')
  const days = words.format(-Math.floor(minutes / (24 * 60)), 'day')
  return days[0].toUpperCase() + days.slice(1)
}

// Happened in the last 14 days
function isRecent(value, now) {
  const age = now - new Date(value)
  return age >= 0 && age < NEWS_DAYS * DAY
}

// In each text, the 1st and 3rd parts are bold

// Gmail or calendar needs reconnecting
export function getReconnectNotices(dashboard) {
  return googleAccounts.flatMap(([id, name, detail]) => {
    const count = dashboard?.[id]?.reconnectRequiredCount ?? 0
    if (!count) return []
    return [
      {
        id: `reconnect:${id}:${count}`,
        kind: 'reconnect',
        text: [name, ' needs reconnecting'],
        detail,
        to: '/parent/accounts',
        state: { connect: id },
      },
    ]
  })
}

// Events at the same time
export function getClashNotices(events, now = new Date()) {
  const dates = Array.from({ length: 8 }, (_, index) => addDays(now, index))
  return findOverlaps(events, dates, now).groups.map((group) => {
    const names = group.events.map(eventName)
    const many = names.length > 2
    return {
      id: `clash:${getDateKey(group.date)}:${group.events
        .map((event) => `${getEventKey(event)}@${event.start.dateTime}`)
        .sort()
        .join('|')}`,
      kind: 'clash',
      text: many
        ? [`${names.length} events`, ' overlap']
        : [names[0], ' and ', names[1], ' are at the same time'],
      detail: many
        ? dayName(group.date, now)
        : `${dayName(group.start, now)} at ${timeName(group.start)}`,
      ...calendarLink(group.date),
    }
  })
}

// Events today and tomorrow
export function getComingUp(events, now = new Date()) {
  const end = addDays(now, 2)
  const seen = new Set()
  return events
    .map((event) => ({ event, range: getEventDateRange(event) }))
    .filter(({ event, range }) => {
      if (!range || range.start >= end) return false
      return isAllDayEvent(event) ? range.end > now : range.start > now
    })
    .filter(({ event, range }) => {
      // The same event can be in two calendars
      const key = `${eventName(event)}:${range.start.getTime()}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((left, right) => left.range.start - right.range.start)
    .slice(0, MAX_COMING_UP)
    .map(({ event, range }) => {
      const date = range.start < now ? now : range.start
      return {
        id: `event:${getEventKey(event)}`,
        kind: 'event',
        text: [
          eventName(event),
          isAllDayEvent(event) && date === now ? ' is today' : ' is coming up',
        ],
        detail: isAllDayEvent(event)
          ? date === now
            ? 'All day'
            : `${dayName(date, now)}, all day`
          : `${dayName(date, now)} at ${timeName(date)}`,
        ...calendarLink(date),
      }
    })
}

// Co-parent joined, or the invitation expired
export function getInvitationNews(status, now = new Date()) {
  const coParent = status?.coParent
  if (coParent?.status === 'accepted') {
    if (!coParent.acceptedAt || !isRecent(coParent.acceptedAt, now)) return []
    return [
      {
        id: `joined:${coParent.acceptedAt}`,
        kind: 'joined',
        text: [coParent.user?.firstName || 'Your co-parent', ' joined your family'],
        detail: timeAgo(coParent.acceptedAt, now),
        to: '/parent/family',
      },
    ]
  }

  // Only the newest invitation matters
  const [latest] = [...(status?.invitations ?? [])].sort(
    (left, right) => new Date(right.createdAt) - new Date(left.createdAt),
  )
  const canExpire = latest?.status === 'pending' || latest?.status === 'expired'
  if (!canExpire || !isRecent(latest.expiresAt, now)) return []
  return [
    {
      id: `expired:${latest.id}`,
      kind: 'expired',
      text: ['Your invitation', ' to ', latest.email, ' expired'],
      detail: timeAgo(latest.expiresAt, now),
      to: '/parent/family',
    },
  ]
}

// Events for the next 7 days, for the bell and the home page
export function loadWeekEvents({ now = new Date() } = {}) {
  return loadFamilyInsightsCalendar({
    now,
    getEvents: (connectionId, calendarId, options) =>
      getCalendarEvents(connectionId, calendarId, { ...options, maxResults: 100 }),
  })
}

// Load everything for the bell
export async function loadNotifications({
  getDashboard = getDashboardData,
  getCalendar = loadWeekEvents,
  getInvitations = getHouseholdInvitationStatus,
  now = new Date(),
} = {}) {
  const [dashboardResult, calendarResult] = await Promise.allSettled([
    getDashboard(),
    getCalendar({ now }),
  ])
  const dashboard = dashboardResult.value
  const calendar = calendarResult.value
  let incomplete = !dashboard || !calendar || Boolean(calendar.message)

  // Only the family owner can see invitations
  let invitations = null
  if (dashboard?.household?.role === 'owner') {
    try {
      invitations = await getInvitations()
    } catch {
      incomplete = true
    }
  }

  const events = calendar?.events ?? []
  return {
    accountId: dashboard?.account?.id || '',
    incomplete,
    needsYou: [...getReconnectNotices(dashboard), ...getClashNotices(events, now)],
    comingUp: getComingUp(events, now),
    news: getInvitationNews(invitations, now),
  }
}

// Turn an id into a short code, so no email or event name is saved
function toCode(id) {
  let first = 5381
  let second = 52711
  for (let index = 0; index < id.length; index += 1) {
    const letter = id.charCodeAt(index)
    first = Math.imul(first, 33) ^ letter
    second = Math.imul(second, 31) ^ letter
  }
  return `${(first >>> 0).toString(36)}${(second >>> 0).toString(36)}`
}

const storageKey = (accountId) => `parentsos-read-notifications:${accountId}`

function readCodes(accountId) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(accountId)))
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

// Ids already read on this device
export function getReadIds(accountId, ids) {
  const codes = accountId ? readCodes(accountId) : []
  return ids.filter((id) => codes.includes(toCode(id)))
}

// Remember what was read
export function saveReadIds(accountId, ids) {
  if (!accountId) return
  try {
    window.localStorage.setItem(
      storageKey(accountId),
      JSON.stringify([...new Set(ids.map(toCode))]),
    )
  } catch {
    // Storage can be blocked. They then show as new next time.
  }
}
