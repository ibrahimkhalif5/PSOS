// Sign in with Google
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { GoogleSignInButton } from './GoogleSignInButton'
import { GoogleSignInConsentDialog } from './GoogleSignInConsentDialog'
import {
  authenticateGoogleCredential,
  getGoogleAuthenticationErrorMessage,
} from '../services/googleAuthenticationService'
import { getPostLoginNavigation } from '../services/authNavigation'
import {
  getMatchingAccountDeletionResumeState,
  isDifferentDeletionAccount,
  recordRecentAuthentication,
} from '../../parent/services/accountDeletionReauthentication'
import {
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'

export function GoogleAuthentication({ disabled = false, onBusyChange }) {
  const location = useLocation()
  const navigate = useNavigate()
  const pendingCredential = useRef('')
  const busyRef = useRef(false)
  const busyChangeHandler = useRef(onBusyChange)
  const [busy, setBusy] = useState(false)
  const [consentOpen, setConsentOpen] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    busyChangeHandler.current = onBusyChange
  }, [onBusyChange])

  function setAuthenticationBusy(nextBusy) {
    busyRef.current = nextBusy
    setBusy(nextBusy)
    busyChangeHandler.current?.(nextBusy)
  }

  function completeAuthentication(result, toastId) {
    pendingCredential.current = ''
    setConsentOpen(false)
    setError('')

    const authenticatedAt = Date.now()
    recordRecentAuthentication(authenticatedAt)
    const deletionAccountChanged = isDifferentDeletionAccount(
      location.state,
      result.user?.id,
    )
    if (deletionAccountChanged) {
      updateToast(
        toastId,
        'warning',
        'Account Changed',
        'Sign in with the original Google account to continue deletion.',
      )
    } else {
      updateToast(
        toastId,
        'success',
        result.isNewUser ? 'Account Created' : 'Google Sign-In Successful',
        result.isNewUser
          ? 'Your verified Google account is ready.'
          : 'Welcome back to ParentsOS.',
      )
    }

    const resumeAccountDeletion = getMatchingAccountDeletionResumeState(
      location.state,
      result.user?.id,
    )
    const navigation = getPostLoginNavigation(
      location.state?.from,
      resumeAccountDeletion,
      authenticatedAt,
    )
    navigate(navigation.to, {
      replace: navigation.replace,
      ...(navigation.state ? { state: navigation.state } : {}),
    })
  }

  async function submitCredential(credential, consentAccepted = false) {
    if (busyRef.current || disabled) return
    setAuthenticationBusy(true)
    setError('')
    const toastId = showLoading(
      consentAccepted ? 'Creating your account…' : 'Signing in with Google…',
      'Verifying your Google account with ParentsOS.',
    )

    try {
      const result = await authenticateGoogleCredential({
        credential,
        consentAccepted,
      })

      if (result.status === 'cancelled') return
      if (result.status === 'authenticated') {
        completeAuthentication(result, toastId)
        return
      }
      if (result.status === 'consent-required' && !consentAccepted) {
        pendingCredential.current = credential
        setConsentOpen(true)
        updateToast(
          toastId,
          'warning',
          'Consent Required',
          'Review the age and policy confirmations to continue.',
        )
        return
      }

      pendingCredential.current = ''
      setConsentOpen(false)
      const message =
        result.status === 'consent-required'
          ? 'ParentsOS could not confirm the required consent. Please try Google again.'
          : getGoogleAuthenticationErrorMessage(result.status)
      setError(message)
      updateToast(toastId, 'error', 'Google Sign-In Failed', message)
    } finally {
      setAuthenticationBusy(false)
    }
  }

  function handleConsentAccepted() {
    const credential = pendingCredential.current
    if (!credential) {
      setConsentOpen(false)
      setError('Your Google sign-in expired. Select Continue with Google to try again.')
      return
    }
    void submitCredential(credential, true)
  }

  function handleConsentOpenChange(nextOpen) {
    setConsentOpen(nextOpen)
    if (!nextOpen && !busyRef.current) {
      pendingCredential.current = ''
    }
  }

  return (
    <section className="google-authentication" aria-busy={busy}>
      <GoogleSignInButton
        onCredential={(credential) => {
          void submitCredential(credential)
        }}
        onError={(message) => setError(message)}
        disabled={busy || disabled}
      />
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      {busy && (
        <p className="parent-form-message" role="status">Signing in with Google…</p>
      )}
      {consentOpen && (
        <GoogleSignInConsentDialog
          open={consentOpen}
          onOpenChange={handleConsentOpenChange}
          withGoogle
          onAccept={handleConsentAccepted}
          busy={busy || disabled}
        />
      )}
    </section>
  )
}
