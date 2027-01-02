import { isWholeInbox } from './gmailChoices'
import { formatSourceDate } from './sourcePresentation'

const failureMessages = {
  reconnect_required: 'Google access was lost. Reconnect this account.',
  rate_limited: 'Gmail asked us to slow down.',
  timeout: 'The last check took too long.',
  interrupted: 'The last check was interrupted.',
  pagination_reset: 'The last check needs to start again.',
  provider_unavailable: 'Gmail was temporarily unavailable.',
}

const monitoringErrorMessages = {
  GMAIL_MONITORING_CHANGED:
    'These settings changed since you opened them. Reload the page, review them, then try again.',
  HOUSEHOLD_OWNER_REQUIRED:
    'Only the household owner can turn this on. Set up your household in My Family first.',
  GMAIL_RECONNECT_REQUIRED: 'Reconnect this Gmail account to continue.',
  GMAIL_RATE_LIMITED: 'Gmail is busy right now. Try again in a few minutes.',
  GMAIL_MONITORING_DISABLED: 'Turn on email checking first.',
  GMAIL_MONITORING_SCOPE_INVALID: 'Review who you chose, then try again.',
  GMAIL_SYNC_BUSY: 'A check is already running. Try again shortly.',
  GMAIL_SYNC_PAGE_RESET: 'That check needs to start again.',
  GMAIL_SYNC_TIMEOUT: 'That check took too long. Try again shortly.',
  GMAIL_SYNC_INTERRUPTED: 'That check was interrupted. Try again shortly.',
  GMAIL_SYNC_UNAVAILABLE: 'Gmail is temporarily unavailable. Try again shortly.',
  GMAIL_LABELS_FAILED: 'We couldn’t confirm your Gmail labels. Try again shortly.',
  INVALID_GMAIL_LABEL_IDS:
    'One of your chosen labels no longer exists in Gmail. Review your labels.',
  GMAIL_INTEGRATION_NOT_CONFIGURED:
    'Gmail isn’t available right now. Please try again later.',
}

// A 409 can also mean the settings changed or a check is busy, so trust the code, not the status.
export function isReconnectRequired(error) {
  return /_RECONNECT_REQUIRED$/.test(error?.code || '')
}

export function getMonitoringErrorMessage(error) {
  if (monitoringErrorMessages[error?.code]) return monitoringErrorMessages[error.code]
  if (error?.code === 'VALIDATION_ERROR')
    return 'Choose at least one person or your inbox, save it, then try again.'
  if (error?.status === undefined && error?.message) return error.message
  return 'We couldn’t update email checking. Please try again.'
}

export function hasAllowedSelection(scope) {
  return Boolean(scope?.senderEmails?.length || scope?.labelIds?.length)
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

export function describeMonitoringScope(scope = {}) {
  const {
    senderEmails = [],
    labelIds = [],
    blockedSenderEmails = [],
    blockedLabelIds = [],
  } = scope
  const blocked = blockedSenderEmails.length + blockedLabelIds.length
  const leftOut = blocked ? [`${blocked} left out`] : []
  if (isWholeInbox(scope)) return ['everything in your inbox', ...leftOut].join(' · ')
  return (
    [
      ...(senderEmails.length
        ? [`${senderEmails.length} ${senderEmails.length === 1 ? 'person' : 'people'}`]
        : []),
      ...(labelIds.length ? [plural(labelIds.length, 'label')] : []),
      ...leftOut,
    ].join(' · ') || 'nothing chosen'
  )
}

// Parents agree once, so this also covers people they add later
export function describeCheckingConsent(scope = {}) {
  if (isWholeInbox(scope))
    return 'By checking this box, you agree that ParentsOS can watch every new email in your inbox, except from people you leave out.'
  const chosen = scope.labelIds?.length ? 'people and labels' : 'people'
  return `By checking this box, you agree that ParentsOS can watch for new emails from the ${chosen} you choose, now or later.`
}

export function describeSync(sync) {
  if (!sync) return ''
  if (sync.status === 'running') return 'Checking for new email…'
  if (sync.status === 'failed')
    return failureMessages[sync.failure] || 'The last check didn’t finish.'
  if (sync.status === 'partial') return 'Some email is still left to check.'
  if (sync.lastSuccessfulAt)
    return `Last checked: ${formatSourceDate(sync.lastSuccessfulAt)}`
  return 'No check has run yet.'
}

export function describeSyncResult(sync) {
  const found = sync.registered
    ? `${plural(sync.registered, 'new email')} found.`
    : 'No new email found.'
  return sync.hasMore ? `${found} There is more to check.` : found
}
