import { hasAllowedSelection } from './gmailMonitoringPresentation'

export const gmailSteps = ['Connect Gmail', 'Choose senders', 'Turn on checking']
export const calendarSteps = ['Connect calendar', 'Choose calendars']

// Steps come from what is saved on the server, never from what was clicked on this page.
export function getGmailStep({ preferences, monitoring }) {
  if (monitoring?.enabled) return 'done'
  return hasAllowedSelection(preferences) ? 'turn-on' : 'choose'
}

export function getCalendarStep(savedIds) {
  return savedIds?.length ? 'done' : 'choose'
}

// Mirrors the server's owner-only rule so people hear about it before the last step.
export function getCheckingLimit(dashboard) {
  const household = dashboard?.household
  if (!household || household.role === 'owner') return ''
  return household.role === 'coparent'
    ? 'Only the household owner can turn on email checking. You can still save your choices.'
    : 'Set up your household in My Family before you turn on email checking. You can still save your choices.'
}

export function getStepStates(labels, currentIndex) {
  return labels.map((label, index) => ({
    label,
    state:
      index < currentIndex ? 'complete' : index === currentIndex ? 'current' : 'upcoming',
  }))
}

export function haveSameChoices(first = {}, second = {}) {
  return ['senderEmails', 'labelIds', 'blockedSenderEmails', 'blockedLabelIds'].every(
    (field) =>
      [...(first[field] || [])].sort().join('\n') ===
      [...(second[field] || [])].sort().join('\n'),
  )
}

export function countChoices({ senderEmails = [], labelIds = [] } = {}) {
  return senderEmails.length + labelIds.length
}

// The server replaces all four lists on every save, so the ones not being changed are sent back as they are.
export function withoutChoice(preferences, field, value) {
  const {
    senderEmails = [],
    labelIds = [],
    blockedSenderEmails = [],
    blockedLabelIds = [],
  } = preferences
  const next = { senderEmails, labelIds, blockedSenderEmails, blockedLabelIds }
  return { ...next, [field]: next[field].filter((entry) => entry !== value) }
}

export const connectionDetails = {
  gmail: {
    title: 'Connect your Gmail',
    description:
      'Bring important family emails into one place, so you can stay on top of what matters.',
    features: [
      [
        'Find relevant senders',
        'Search for schools, activity providers and other important contacts.',
      ],
      ['You choose what matters', 'Pick specific people, or your whole inbox.'],
      [
        'Keep your family organized',
        'See new emails from your choices together in one list.',
      ],
    ],
    privacy: [
      'You control which senders you select.',
      'You can disconnect Gmail at any time.',
      'ParentsOS does not send, change or delete your emails.',
    ],
  },
  calendar: {
    title: 'Connect your Google Calendar',
    description:
      'Bring your family’s events into one place, so you can see what’s coming up.',
    features: [
      ['Find your calendars', 'See the calendars in your Google account.'],
      ['You choose what to show', 'Select only the calendars you want to include.'],
      [
        'Keep your family organized',
        'See events from your choices together in My Calendar.',
      ],
    ],
    privacy: [
      'You control which calendars you select.',
      'You can disconnect Google Calendar at any time.',
      'ParentsOS does not change your events unless you say yes.',
    ],
  },
  calendarChanges: {
    title: 'Allow ParentsOS to update your calendar?',
    description:
      'ParentsOS can only see your events right now. Allow changes to add and edit them from here.',
    features: [
      ['Add events', 'New events you create here are saved to your Google Calendar.'],
      [
        'Edit or delete events',
        'Fix a time or remove an event without leaving ParentsOS.',
      ],
    ],
    privacy: [
      'Your calendar changes only when you press save or delete.',
      'You can disconnect Google Calendar at any time.',
    ],
  },
}
