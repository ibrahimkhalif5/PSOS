export const ACCOUNT_DELETION_AUTH_WINDOW_MS = 5 * 60 * 1000

const recentAuthenticationKey = 'parentsos:recent-authentication-at'
const allowedDeletionScopes = new Set(['account', 'household'])
const allowedDeletionReasons = new Set([
  'not_using_service',
  'privacy_concerns',
  'technical_issues',
  'too_many_notifications',
  'other',
])

function getSessionStorage() {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function recordRecentAuthentication(
  now = Date.now(),
  storage = getSessionStorage(),
) {
  if (!storage || !Number.isSafeInteger(now) || now < 0) return false
  try {
    storage.setItem(recentAuthenticationKey, String(now))
    return true
  } catch {
    return false
  }
}

export function hasRecentAuthentication(
  now = Date.now(),
  storage = getSessionStorage(),
  fallbackAuthenticatedAt,
) {
  if (!Number.isSafeInteger(now) || now < 0) return false
  const timestamps = []
  if (storage) {
    try {
      const stored = storage.getItem(recentAuthenticationKey)
      if (stored && /^\d+$/.test(stored)) timestamps.push(Number(stored))
    } catch {
      // Route state may still provide the timestamp when session storage is unavailable.
    }
  }
  if (Number.isSafeInteger(fallbackAuthenticatedAt))
    timestamps.push(fallbackAuthenticatedAt)
  return timestamps.some((authenticatedAt) => {
    const age = now - authenticatedAt
    return (
      Number.isSafeInteger(authenticatedAt) &&
      age >= 0 &&
      age <= ACCOUNT_DELETION_AUTH_WINDOW_MS
    )
  })
}

export function getAccountDeletionResumeState(value) {
  if (!value || typeof value !== 'object') return null
  if (
    !allowedDeletionScopes.has(value.scope) ||
    !allowedDeletionReasons.has(value.reason)
  )
    return null
  return {
    scope: value.scope,
    reason: value.reason,
    deletionConfirmed: value.deletionConfirmed === true,
  }
}

// Google sign-in replaces the session, so deletion may only resume for the account that started it.
export function getMatchingAccountDeletionResumeState(loginState, signedInUserId) {
  if (!signedInUserId || signedInUserId !== loginState?.deletionUserId) return null
  return getAccountDeletionResumeState(loginState.accountDeletionResume)
}

export function isDifferentDeletionAccount(loginState, signedInUserId) {
  return (
    loginState?.forceReauthenticationForDeletion === true &&
    signedInUserId !== loginState.deletionUserId
  )
}

export function getAccountDeletionReauthenticationNavigation(location, deletionState) {
  const resumeState = getAccountDeletionResumeState(deletionState)
  return {
    to: '/login',
    replace: true,
    state: {
      from: {
        pathname: location.pathname,
        search: location.search || '',
        hash: location.hash || '',
      },
      forceReauthenticationForDeletion: true,
      deletionUserId: deletionState.userId,
      ...(resumeState ? { accountDeletionResume: resumeState } : {}),
    },
  }
}

export function requiresCurrentPassword(registrationMethod) {
  return registrationMethod === 'email_password'
}

export function requiresGoogleAccountDeletionReauthentication(error, registrationMethod) {
  return (
    registrationMethod === 'google' &&
    (error?.code === 'GOOGLE_REAUTHENTICATION_REQUIRED' ||
      error?.code === 'RECENT_AUTHENTICATION_REQUIRED')
  )
}
