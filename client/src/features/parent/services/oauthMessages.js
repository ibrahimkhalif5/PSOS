export function getOAuthCallbackFailureMessage(provider, error = {}) {
  const serviceName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  const prefix = provider === 'gmail' ? 'GMAIL' : 'CALENDAR'

  if (error.code === `${prefix}_AUTHORIZATION_CANCELLED`) {
    return `${serviceName} authorization was cancelled. No connection was added.`
  }
  if (error.code === 'CALENDAR_WRITE_AUTHORIZATION_CANCELLED') {
    return 'Calendar event access was not approved. No events were changed.'
  }
  if (error.code === 'CALENDAR_WRITE_SCOPE_MISSING') {
    return 'Google did not grant event access. Start again and approve the requested Calendar permission.'
  }
  if (error.code === 'CALENDAR_WRITE_ALREADY_AUTHORIZED') {
    return 'Google Calendar event access is already enabled for this account.'
  }
  if (error.code === 'CALENDAR_RECONNECT_REQUIRED') {
    return 'Reconnect this Google Calendar account in Connected Accounts before continuing.'
  }
  if (error.code === 'CALENDAR_CONNECTION_NOT_FOUND') {
    return 'This Calendar connection is no longer available. Refresh Connected Accounts and try again.'
  }
  if (error.code === 'UNAUTHENTICATED') {
    return 'Your ParentSOS session has expired. Sign in again and retry the authorization.'
  }
  if (error.code === `${prefix}_INTEGRATION_NOT_CONFIGURED`) {
    return `${serviceName} isn’t available to connect right now. Please try again later.`
  }
  if (error.code === `${prefix}_AUTHORIZATION_FAILED`) {
    return `${serviceName} authorization could not be started. Please try again.`
  }
  if (error.code === 'INVALID_OAUTH_STATE') {
    return `${serviceName} authorization could not be verified. The request may have expired; start again.`
  }
  if (error.code === `${prefix}_AUTHORIZATION_CODE_MISSING`) {
    return `Google did not return an authorization code for ${serviceName}. Start again and approve the requested access.`
  }
  if (error.code === `${prefix}_OAUTH_FAILED`) {
    return `${serviceName} authorization could not be completed. Please try again.`
  }
  if (error.status === 503) {
    return `${serviceName} isn’t available to connect right now. Please try again later.`
  }
  return error.message || `${serviceName} authorization could not be completed.`
}

export function getOAuthPopupClosedMessage(
  provider,
  popupClosed,
  intent = 'read',
  timedOut = false,
) {
  const serviceName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  if (intent === 'write') {
    if (timedOut) {
      return 'Google Calendar event authorization timed out. The existing read access is unchanged; try again when ready.'
    }
    return popupClosed
      ? 'Google Calendar event access was not enabled. You can try again when ready.'
      : 'Google Calendar event authorization is still open. Finish or close the pop-up when ready.'
  }
  if (timedOut) {
    return `${serviceName} authorization timed out before completion. Try again when ready.`
  }
  return popupClosed
    ? `${serviceName} authorization window closed before a completion message arrived. It may have been cancelled; you can safely try again.`
    : `${serviceName} authorization is still open. Finish or close the pop-up when ready.`
}
