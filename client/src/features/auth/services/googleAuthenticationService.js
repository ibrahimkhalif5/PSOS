import { getAuthenticatedAccount, signInWithGoogle } from './parentAuthService'

export async function authenticateGoogleCredential({
  credential,
  consentAccepted = false,
}) {
  if (typeof credential !== 'string' || !credential.trim()) {
    return { status: 'cancelled' }
  }

  try {
    const result = await signInWithGoogle({
      credential,
      ...(consentAccepted
        ? {
            ageConfirmed: true,
            acceptTermsOfService: true,
            acceptPrivacyPolicy: true,
          }
        : {}),
    })
    if (!result?.user?.id || typeof result.isNewUser !== 'boolean') {
      return { status: 'failed' }
    }

    let sessionUser
    try {
      sessionUser = await getAuthenticatedAccount()
    } catch {
      return { status: 'session-failed' }
    }
    if (sessionUser?.id !== result.user.id) {
      return { status: 'session-failed' }
    }

    return {
      status: 'authenticated',
      user: result.user,
      isNewUser: result.isNewUser,
    }
  } catch (error) {
    switch (error?.code) {
      case 'GOOGLE_REGISTRATION_CONSENT_REQUIRED':
        return { status: 'consent-required' }
      case 'GOOGLE_CREDENTIAL_INVALID':
        return { status: 'invalid-credential' }
      case 'GOOGLE_ACCOUNT_CONFLICT':
        return { status: 'account-conflict' }
      case 'GOOGLE_SIGN_IN_UNAVAILABLE':
        return { status: 'unavailable' }
      case 'GOOGLE_SIGN_IN_CONFIGURATION':
        return { status: 'configuration-error' }
      case 'GOOGLE_PROFILE_INCOMPLETE':
        return { status: 'profile-incomplete' }
      default:
        return error?.status === undefined
          ? { status: 'network-error' }
          : { status: 'failed' }
    }
  }
}

export function getGoogleAuthenticationErrorMessage(status) {
  switch (status) {
    case 'invalid-credential':
      return 'Google could not verify this sign-in. Select Continue with Google to get a fresh credential.'
    case 'account-conflict':
      return 'This email belongs to an existing ParentsOS sign-in method. Sign in with that method; account linking is not available.'
    case 'unavailable':
      return 'Google sign-in is temporarily unavailable. Please try again later.'
    case 'configuration-error':
      return 'Google sign-in is not configured correctly. Please contact support.'
    case 'profile-incomplete':
      return 'Your Google profile needs a first name before ParentsOS can create an account.'
    case 'network-error':
      return 'We could not connect to ParentsOS. Check your connection and try again.'
    case 'session-failed':
      return 'Google was verified, but ParentsOS could not confirm your signed-in session. Please try again.'
    default:
      return 'Google sign-in could not be completed. Please try again.'
  }
}
