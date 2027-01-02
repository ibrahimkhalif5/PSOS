export function getOAuthCallbackFailureMessage(provider, error = {}) {
  const serviceName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  const prefix = provider === 'gmail' ? 'GMAIL' : 'CALENDAR'

  if (error.code === `${prefix}_AUTHORIZATION_CANCELLED`) {
    return `${serviceName} authorization was cancelled. No connection was added.`
  }
  if (error.code === 'CALENDAR_WRITE_AUTHORIZATION_CANCELLED') {
    return 'You didn’t allow calendar changes, so nothing was changed. You can allow them any time.'
  }
  if (error.code === 'CALENDAR_WRITE_SCOPE_MISSING') {
    return 'Calendar changes are not allowed yet. Try again and approve the permission in the Google window.'
  }
  if (error.code === 'CALENDAR_WRITE_ALREADY_AUTHORIZED') {
    return 'Calendar changes are already allowed for this account.'
  }
  if (error.code === `${prefix}_REDIRECT_URI_MISMATCH`) {
    return `Google rejected the configured ${serviceName} callback URL. Verify that it is registered for this OAuth client.`
  }
  if (error.code === `${prefix}_OAUTH_CLIENT_REJECTED`) {
    return `Google rejected the ${serviceName} OAuth client configuration. Verify the backend client ID and secret.`
  }
  if (error.code === `${prefix}_AUTHORIZATION_CODE_INVALID`) {
    return `The Google ${serviceName} authorization code expired or was already used. Start a fresh authorization attempt.`
  }
  if (error.code === `${prefix}_TOKEN_EXCHANGE_FAILED`) {
    return `Google could not exchange the ${serviceName} authorization code. Try again; if it continues, check the OAuth client configuration.`
  }
  if (error.code === `${prefix}_TOKEN_VALIDATION_FAILED`) {
    return `Google did not return a usable ${serviceName} authorization token. Start a fresh authorization attempt.`
  }
  if (error.code === `${prefix}_SCOPE_MISSING`) {
    return `Google did not grant the required ${serviceName} permissions. Retry and approve the requested access.`
  }
  if (error.code === `${prefix}_SCOPE_CONFIGURATION_INVALID`) {
    return `Google rejected the requested ${serviceName} permissions. Verify the configured OAuth scopes.`
  }
  if (error.code === `${prefix}_PROFILE_LOOKUP_FAILED`) {
    return `Google authorization completed, but ParentsOS could not verify the ${serviceName} account profile.`
  }
  if (error.code === `${prefix}_ACCOUNT_ALREADY_LINKED`) {
    return `This ${serviceName} account is already connected to a different ParentsOS account. Sign in to that ParentsOS account to manage it.`
  }
  if (error.code === `${prefix}_CONNECTION_SAVE_FAILED`) {
    return `Google authorized ${serviceName}, but ParentsOS could not save the connection. Refresh the page and check its status before retrying.`
  }
  if (error.code === `${prefix}_SESSION_PERSISTENCE_FAILED`) {
    return 'ParentsOS could not save the secure authorization session. Refresh Connected Accounts and try again.'
  }
  if (error.code === `${prefix}_PROVIDER_UNAVAILABLE`) {
    return `Google ${serviceName} authorization is temporarily unavailable. Try again shortly.`
  }
  if (error.code === 'UNAUTHENTICATED') {
    return 'Your ParentsOS session has expired. Sign in again, then retry authorization.'
  }
  if (
    error.code === 'GMAIL_INTEGRATION_NOT_CONFIGURED' ||
    error.code === 'CALENDAR_INTEGRATION_NOT_CONFIGURED'
  ) {
    return `${serviceName} is not available to connect right now. Please try again later.`
  }
  if (
    error.code === 'GMAIL_AUTHORIZATION_FAILED' ||
    error.code === 'CALENDAR_AUTHORIZATION_FAILED'
  ) {
    return `${serviceName} authorization could not be started. Please try again.`
  }
  if (error.code === 'CALENDAR_CONNECTION_NOT_FOUND') {
    return 'This Calendar connection is no longer available. Refresh and try again.'
  }
  if (error.code === 'CALENDAR_RECONNECT_REQUIRED') {
    return 'Reconnect this Google Calendar account in Connected Accounts before continuing.'
  }
  if (error.code === 'INVALID_OAUTH_STATE') {
    return `${serviceName} authorization could not be verified. The request may have expired; start again.`
  }
  if (error.code === `${prefix}_AUTHORIZATION_CODE_MISSING`) {
    return `${serviceName} authorization was not completed. Try again and approve the requested access.`
  }
  if (error.code === `${prefix}_OAUTH_FAILED`) {
    return `${serviceName} authorization could not be completed. Please try again.`
  }
  if (error.status === 503) {
    return `${serviceName} isn’t available to connect right now. Please try again later.`
  }
  return `${serviceName} authorization could not be completed. Try again or skip this step.`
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
      return 'That took too long, so calendar changes are not allowed yet. Try again when you’re ready.'
    }
    return popupClosed
      ? 'The Google window was closed, so calendar changes are not allowed yet. You can try again any time.'
      : 'Finish Google authorization or close the window to cancel.'
  }
  if (timedOut)
    return `${serviceName} authorization was not completed. No new connection was added. Try again or skip this step.`
  return popupClosed
    ? `The Google window was closed before ${serviceName} was connected. No new connection was added. You can try again any time.`
    : `Finish ${serviceName} authorization or close the window to cancel.`
}
