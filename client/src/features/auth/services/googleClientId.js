const googleWebClientIdPattern = /^\d+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/

export function getGoogleClientIdIssue(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return {
      code: 'missing-client-id',
      retryable: false,
      message: 'Google Sign-In is not configured in this frontend. Set VITE_GOOGLE_CLIENT_ID and restart Vite.'
    }
  }

  if (!googleWebClientIdPattern.test(value.trim())) {
    return {
      code: 'invalid-client-id',
      retryable: false,
      message: 'Google Sign-In has an invalid web Client ID configuration.'
    }
  }

  return null
}

export function validateGoogleClientId(value) {
  const issue = getGoogleClientIdIssue(value)
  if (issue) {
    const error = new Error(issue.message)
    error.code = issue.code
    error.retryable = issue.retryable
    throw error
  }

  return value.trim()
}
