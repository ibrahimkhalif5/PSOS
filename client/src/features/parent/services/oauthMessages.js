export function getOAuthCallbackFailureMessage(provider, error = {}) {
  const serviceName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  const prefix = provider === 'gmail' ? 'GMAIL' : 'CALENDAR'

  if (error.code === `${prefix}_AUTHORIZATION_CANCELLED`) {
    return `${serviceName} authorization was cancelled. No connection was added.`
  }
  if (error.code === 'INVALID_OAUTH_STATE') {
    return `${serviceName} authorization could not be verified. The request may have expired; start again.`
  }
  if (error.code === `${prefix}_AUTHORIZATION_CODE_MISSING`) {
    return `Google did not return an authorization code for ${serviceName}. Start again and approve the requested access.`
  }
  if (error.code === `${prefix}_OAUTH_FAILED`) {
    return `${serviceName} authorization could not be completed. Check the message in the authorization window and try again.`
  }
  if (error.status === 503) {
    return `${serviceName} isn’t available to connect right now. Please try again later.`
  }
  return error.message || `${serviceName} authorization could not be completed.`
}

export function getOAuthPopupClosedMessage(provider, popupClosed) {
  const serviceName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  return popupClosed
    ? `${serviceName} authorization ended without creating a connection. It may have been cancelled. If the pop-up showed an error, its message explains what went wrong; you can safely close it and try again.`
    : `${serviceName} authorization did not create a connection before the wait timed out. Check the message in the pop-up and try again.`
}
