const GOOGLE_SIGN_IN_CONSENT_KEY = 'parentsos.google-sign-in-consent.v1'

function getBrowserStorage() {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function isGoogleSignInConsentComplete({ ageConfirmed, policiesAccepted }) {
  return ageConfirmed === true && policiesAccepted === true
}

export function getGoogleSignInConsentDescription(mode = 'google') {
  return mode === 'registration'
    ? 'Confirm your age and review ParentSOS’s policies before creating your account.'
    : 'Please confirm your age and agree to our terms to continue.'
}

export async function authenticateGoogleCredential({
  credential,
  consentAccepted = false,
  authenticate,
  onConsentRecorded,
}) {
  if (typeof credential !== 'string' || !credential.trim()) return { status: 'cancelled' }

  const response = await authenticate({
    credential,
    ...(consentAccepted ? {
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    } : {}),
  })

  if (consentAccepted) onConsentRecorded?.()
  return { status: 'authenticated', response }
}

export function hasRememberedGoogleSignInConsent(storage = getBrowserStorage()) {
  try {
    return storage?.getItem(GOOGLE_SIGN_IN_CONSENT_KEY) === 'accepted'
  } catch {
    return false
  }
}

export function rememberGoogleSignInConsent(storage = getBrowserStorage()) {
  try {
    storage?.setItem(GOOGLE_SIGN_IN_CONSENT_KEY, 'accepted')
  } catch {
    // The backend still enforces consent if browser storage is unavailable.
  }
}

export function clearRememberedGoogleSignInConsent(storage = getBrowserStorage()) {
  try {
    storage?.removeItem(GOOGLE_SIGN_IN_CONSENT_KEY)
  } catch {
    // A stale local preference cannot bypass backend consent validation.
  }
}
