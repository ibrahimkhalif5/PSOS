import { getMonitoringErrorMessage } from './gmailMonitoringPresentation'

export function describeConnectionError(error, provider) {
  if (error.status === 401) return 'Your session has expired. Sign in again and retry.'
  if (error.status === 403)
    return `We couldn't update your ${provider} connection. Check your account access and try again.`
  if (error.status === 404)
    return 'This connection is no longer available. Refresh the page to see current connections.'
  if (
    error.code === 'GMAIL_MONITORING_CHANGED' ||
    error.code === 'INVALID_GMAIL_LABEL_IDS'
  )
    return getMonitoringErrorMessage(error)
  if (error.status === 409) return 'Reconnect this Google account, then try again.'
  if (error.status === 429)
    return 'Google is temporarily unavailable. Wait a moment and try again.'
  if (error.status === 502)
    return `${provider === 'Calendar' ? 'Google Calendar' : provider} could not be reached. Try again shortly.`
  if (error.status === 503)
    return `${provider} isn’t available to connect right now. Please try again later.`
  return `We couldn't update your ${provider} connection. Please try again.`
}
