import { getClashNotices, getReconnectNotices } from './parentNotifications'

export const setupSteps = ['household', 'email', 'calendar', 'summary']
export const weekdays = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
]
const minutesLeft = [3, 2, 2, 1]

function hasConnection(provider) {
  return (
    (provider?.connectedAccountCount ?? 0) + (provider?.reconnectRequiredCount ?? 0) > 0
  )
}

// What is done comes from the server. Only "Skip for now" is remembered on this device.
export function getSetupState(dashboard, skipped = []) {
  const done = {
    household: Boolean(dashboard?.household?.id),
    email: hasConnection(dashboard?.gmail),
    calendar: hasConnection(dashboard?.calendar),
    summary: Boolean(dashboard?.summaryPreferences?.configured),
  }
  const current = setupSteps.find((id) => !done[id] && !skipped.includes(id)) || 'summary'
  // Saving the summary is the last step, so disconnecting an account later never restarts setup.
  return { done, current, finished: done.summary }
}

export function getProgressLabel(step) {
  const index = setupSteps.indexOf(step)
  const minutes = minutesLeft[index]
  return `Step ${index + 1} of ${setupSteps.length} · About ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`
}

function capitalize(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : ''
}

export function formatTime(value) {
  const [hours, minutes] = String(value || '')
    .split(':')
    .map(Number)
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return ''
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`
}

export function describeSummary({ configured, frequency, deliveryTime, weeklyDay } = {}) {
  if (!configured) return 'Not chosen yet'
  return frequency === 'weekly'
    ? `Weekly on ${capitalize(weeklyDay || 'monday')} at ${formatTime(deliveryTime)}`
    : `Daily at ${formatTime(deliveryTime)}`
}

export function describeFirstSummary({ frequency, deliveryTime, weeklyDay }) {
  return `${frequency === 'weekly' ? capitalize(weeklyDay) : 'tomorrow'} at ${formatTime(deliveryTime)}`
}

export function describeConnections(dashboard) {
  const names = [
    hasConnection(dashboard?.gmail) && 'Gmail',
    hasConnection(dashboard?.calendar) && 'Google Calendar',
  ].filter(Boolean)
  return names.join(', ') || 'Nothing yet'
}

// An invitation stays "accepted" after a co-parent leaves, so who is in the household now comes first.
export function getCoParentState(household) {
  if (household?.coParent?.membershipStatus === 'accepted') return 'joined'
  return household?.coParent?.latestInvitation?.status === 'pending' ? 'invited' : 'none'
}

export function getAttentionItems(dashboard) {
  const items = []
  if (dashboard?.gmail?.sourceSelectionStatus === 'incomplete') {
    items.push({
      id: 'senders',
      title: 'Choose whose emails to check',
      action: 'Choose senders',
      detail:
        'Your Gmail is connected. Pick your school, coach or anyone who sends family information.',
      to: '/parent/accounts',
    })
  }
  if (dashboard?.calendar?.setupStatus === 'selection_incomplete') {
    items.push({
      id: 'calendars',
      title: 'Pick the calendars to include',
      action: 'Pick calendars',
      detail: 'Your Google Calendar is connected, but no calendars are chosen yet.',
      to: '/parent/accounts',
    })
  }
  if (getCoParentState(dashboard?.household) === 'invited') {
    items.push({
      id: 'invitation',
      title: 'Your co-parent hasn’t joined yet',
      action: 'View invitation',
      detail: 'We sent the invitation. You can check it in My Family.',
      to: '/parent/family',
    })
  }
  return items
}

// What the home page counts: setup, clashes and lost accounts
export function getHomeAttention(dashboard, calendar) {
  const clashes = getClashNotices(calendar?.events ?? []).map((clash) => ({
    id: clash.id,
    kind: 'clash',
    title: clash.text.join(''),
    detail: clash.detail,
    action: 'See calendar',
    to: clash.to,
    state: clash.state,
  }))
  const items = [...clashes, ...getAttentionItems(dashboard)]
  const lostCount = getReconnectNotices(dashboard).length

  // Only say "nothing" when the whole calendar was checked
  const hasCalendar = dashboard?.calendar?.connectedAccountCount > 0
  const status = calendar?.status
  const failed = hasCalendar && (status === 'error' || Boolean(calendar?.message))
  return {
    items,
    lostCount,
    count: items.length + lostCount,
    failed,
    checking: hasCalendar && status === 'loading',
  }
}

// Stand-in for design review: the real questions will come from ParentsOS reading the parent's own words.
const followUps = [
  [
    /step-?(child|son|daughter|kid)/i,
    'You mentioned a stepchild. Would you like to invite their other parent too?',
  ],
  [
    /custody|co-?parent|alternat|every other week/i,
    'Is there a co-parenting schedule you’d like included in your summaries?',
  ],
  [
    /\b(mom|mum|mother|dad|father|grandma|grandpa|grandmother|grandfather)\b/i,
    'You mentioned helping a parent. Should we include their appointments in your summaries?',
  ],
  [
    /soccer|dance|hockey|swim|piano|basketball|gymnastics|karate|music/i,
    'Should we keep an eye on the activities you mentioned?',
  ],
]

export function getFollowUpQuestions(text = '') {
  return followUps
    .filter(([pattern]) => pattern.test(text))
    .map(([, question]) => question)
    .slice(0, 2)
}

const storageKey = (accountId) => `parentsos-setup-skipped:${accountId}`

export function readSkippedSteps(accountId) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(accountId)))
    return Array.isArray(saved) ? saved.filter((id) => setupSteps.includes(id)) : []
  } catch {
    return []
  }
}

export function saveSkippedSteps(accountId, skipped) {
  try {
    window.localStorage.setItem(storageKey(accountId), JSON.stringify(skipped))
  } catch {
    // Private browsing can block storage. The step then shows again next time.
  }
}
