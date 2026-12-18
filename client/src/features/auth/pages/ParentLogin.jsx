import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { GoogleSignInButton, GoogleSignInTrigger } from '../components/GoogleSignInButton'
import { GoogleSignInConsentDialog } from '../components/GoogleSignInConsentDialog'
import { getAuthenticatedAccount, loginAccount, resendVerificationEmail, signInWithGoogle } from '../services/parentAuthService'
import { getLoginFieldErrors } from '../services/authFormValidation'
import { getParentReturnPath, getPostLoginNavigation } from '../services/authNavigation'
import {
  getAccountDeletionResumeState,
  recordRecentAuthentication,
} from '../../parent/services/accountDeletionReauthentication'
import {
  authenticateGoogleCredential,
  clearRememberedGoogleSignInConsent,
  hasRememberedGoogleSignInConsent,
  rememberGoogleSignInConsent,
} from '../services/googleSignInConsent'
import { getReturnNavigationState } from '../../../services/navigationContext'
import { Loading } from '../../../components/common/Loading'
import { showLoading, showWarning, updateToast } from '../../../components/ui/notifications/toastService'

export default function ParentLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const sessionExpired = location.state?.sessionExpired
  const reauthenticateForDeletion = location.state?.forceReauthenticationForDeletion === true
  const skipSessionCheck = location.state?.parentSessionCheckedUnauthenticated === true || reauthenticateForDeletion
  const [sessionStatus, setSessionStatus] = useState(skipSessionCheck ? 'unauthenticated' : 'checking')
  const [sessionError, setSessionError] = useState('')
  const [sessionAttempt, setSessionAttempt] = useState(0)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [verificationRequired, setVerificationRequired] = useState(false)
  const [verificationNotice, setVerificationNotice] = useState('')
  const [resendBusy, setResendBusy] = useState(false)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [googleConsentComplete, setGoogleConsentComplete] = useState(hasRememberedGoogleSignInConsent)
  const [googleConsentOpen, setGoogleConsentOpen] = useState(false)
  const [googleConsentNotice, setGoogleConsentNotice] = useState('')
  const [loginAttempted, setLoginAttempted] = useState(false)
  const loginFieldErrors = loginAttempted ? getLoginFieldErrors(email, password) : {}

  function navigateAfterSuccessfulSignIn(authenticatedAt) {
    const resumeAccountDeletion = getAccountDeletionResumeState(location.state?.accountDeletionResume)
    const navigation = getPostLoginNavigation(location.state?.from, resumeAccountDeletion, authenticatedAt)
    navigate(navigation.to, {
      replace: navigation.replace,
      ...(navigation.state ? { state: navigation.state } : {}),
    })
  }

  useEffect(() => {
    if (skipSessionCheck) return undefined
    let active = true
    getAuthenticatedAccount().then((account) => {
      if (!active) return
      if (account?.id) {
        navigate(getParentReturnPath(location.state?.from), { replace: true })
      } else {
        setSessionError('The current account could not be verified. Please try again.')
        setSessionStatus('unavailable')
      }
    }).catch((requestError) => {
      if (!active) return
      if (requestError.status === 401) {
        setSessionStatus('unauthenticated')
      } else {
        setSessionError(requestError.message || 'ParentSOS could not check your session. Please try again.')
        setSessionStatus('unavailable')
      }
    })
    return () => { active = false }
  }, [location.state, navigate, sessionAttempt, skipSessionCheck])

  useEffect(() => {
    if (sessionExpired && sessionStatus === 'unauthenticated') {
      showWarning('Session Expired', 'Please sign in to continue. Your session may have expired.', { id: 'parent-session-expired' })
    }
  }, [sessionExpired, sessionStatus])

  if (sessionStatus === 'checking') return <Loading label="Checking your ParentSOS session" />
  if (sessionStatus === 'unavailable') {
    return <section className="parent-auth-unavailable"><div><h1>We couldn’t check your session.</h1><p>{sessionError}</p><button className="button" type="button" onClick={() => { setSessionStatus('checking'); setSessionError(''); setSessionAttempt((value) => value + 1) }}>Try again</button></div></section>
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setVerificationRequired(false)
    setVerificationNotice('')
    setLoginAttempted(true)
    const validationErrors = getLoginFieldErrors(email, password)
    if (Object.keys(validationErrors).length > 0) {
      setError('Please correct the highlighted fields.')
      return
    }
    setBusy(true)
    const toastId = showLoading('Signing in…', 'Checking your ParentSOS account.')
    try {
      await loginAccount({ email: email.trim(), password })
      const authenticatedAt = Date.now()
      recordRecentAuthentication(authenticatedAt)
      updateToast(toastId, 'success', 'Login Successful', 'Welcome back to ParentSOS.')
      navigateAfterSuccessfulSignIn(authenticatedAt)
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      if (requestError.code === 'EMAIL_NOT_VERIFIED') {
        setVerificationRequired(true)
        setVerificationNotice('Your email address must be verified before you can sign in.')
        setError('')
        updateToast(toastId, 'warning', 'Action Required', 'Please complete your email verification.')
      } else {
        const message = requestError.code === 'INVALID_CREDENTIALS'
          ? 'Invalid email or password. Please try again.'
          : [requestError.message || 'Sign in could not be completed. Please try again.', details].filter(Boolean).join(' ')
        setError(message)
        updateToast(toastId, 'error', 'Login Failed', message)
      }
    } finally {
      setBusy(false)
    }
  }

  async function resendVerification() {
    setError('')
    if (getLoginFieldErrors(email, '').email) {
      setError('Enter a valid email address before requesting verification.')
      return
    }
    setResendBusy(true)
    const toastId = showLoading('Requesting verification email…', 'Submitting your verification request.')
    try {
      const result = await resendVerificationEmail(email)
      setVerificationNotice(result.message)
      updateToast(toastId, 'info', 'Verification Request Received', result.message)
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      const message = [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Verification Request Failed', message)
    } finally {
      setResendBusy(false)
    }
  }

  async function handleGoogleCredential(credential, consentAccepted = false) {
    if (googleBusy || busy) return
    setError('')
    setGoogleBusy(true)
    const toastId = showLoading('Signing in with Google…', 'Verifying your Google account with ParentSOS.')
    try {
      const authentication = await authenticateGoogleCredential({
        credential,
        consentAccepted,
        authenticate: signInWithGoogle,
        onConsentRecorded: rememberGoogleSignInConsent,
      })
      if (authentication.status === 'cancelled') return
      const authenticatedAt = Date.now()
      recordRecentAuthentication(authenticatedAt)
      if (consentAccepted) setGoogleConsentComplete(true)
      setGoogleConsentOpen(false)
      setGoogleConsentNotice('')
      updateToast(toastId, 'success', 'Google Sign-In Successful', 'Welcome to ParentSOS.')
      navigateAfterSuccessfulSignIn(authenticatedAt)
    } catch (requestError) {
      if (!consentAccepted && requestError.code === 'GOOGLE_REGISTRATION_CONSENT_REQUIRED') {
        clearRememberedGoogleSignInConsent()
        setGoogleConsentComplete(false)
        setGoogleConsentNotice('This Google account needs consent before it can be registered. Review both items, then continue with Google again.')
        setGoogleConsentOpen(true)
        updateToast(toastId, 'warning', 'Consent Required', 'Review the age and policy confirmations to continue.')
        return
      }

      const message = requestError.code === 'GOOGLE_ACCOUNT_CONFLICT'
          ? 'This email is already associated with another ParentSOS account. Sign in using that account; account linking is not available.'
          : requestError.message
      setError(message)
      setGoogleConsentOpen(false)
      updateToast(toastId, 'error', 'Google Sign-In Failed', message)
    } finally {
      setGoogleBusy(false)
    }
  }

  return (
      <ParentAuthCard pageClassName="parent-auth-page-login" eyebrow="SIGN IN" title="Welcome back" description="Your family space is ready when you are.">
      <form className="parent-auth-form" onSubmit={handleSubmit} noValidate aria-busy={busy || googleBusy}>
        <label htmlFor="login-email">Email address<input id="login-email" type="email" name="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(''); setVerificationNotice(''); setVerificationRequired(false) }} autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck="false" maxLength={254} aria-invalid={Boolean(loginFieldErrors.email)} aria-describedby={loginFieldErrors.email ? 'login-email-error' : undefined} disabled={busy || googleBusy} required />{loginFieldErrors.email && <small className="parent-field-error" id="login-email-error">{loginFieldErrors.email}</small>}</label>
        <label htmlFor="login-password">Password<div className="parent-password-field"><input id="login-password" type={showPassword ? 'text' : 'password'} name="password" value={password} onChange={(event) => { setPassword(event.target.value); setError(''); setVerificationNotice(''); setVerificationRequired(false) }} autoComplete="current-password" maxLength={1024} aria-invalid={Boolean(loginFieldErrors.password)} aria-describedby={loginFieldErrors.password ? 'login-password-error' : undefined} disabled={busy || googleBusy} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="login-password" onClick={() => setShowPassword((value) => !value)} disabled={busy || googleBusy}>{showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div>{loginFieldErrors.password && <small className="parent-field-error" id="login-password-error">{loginFieldErrors.password}</small>}</label>
        <div className="parent-login-options">
          <label className="parent-checkbox persistent-login-option"><input type="checkbox" checked={false} disabled /> <span>Keep me signed in</span></label>
          <Link className="text-button" to="/forgot-password" state={{ email, ...getReturnNavigationState(location) }}>Forgot password?</Link>
        </div>
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        {reauthenticateForDeletion && <p className="parent-form-message is-success" role="status">Sign in again to verify your identity before deleting your account. Your selected option and reason will be kept.</p>}
        {verificationNotice && <p className="parent-form-message is-success" role="status">{verificationNotice}</p>}
        {verificationRequired && <button className="text-button" type="button" onClick={resendVerification} disabled={resendBusy || !email.trim()}>{resendBusy ? 'Sending…' : 'Resend verification email'}</button>}
        {verificationRequired && <Link className="text-button" to={`/verify-email?email=${encodeURIComponent(email.trim())}`} state={{ from: location.state?.from }}>Continue to email verification</Link>}
        <button className="button parent-submit" type="submit" disabled={busy || googleBusy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <div className="parent-auth-divider"><span>OR</span></div>
      {googleConsentComplete
        ? <GoogleSignInButton onCredential={handleGoogleCredential} disabled={googleBusy || busy} onError={setError} />
        : <GoogleSignInTrigger onClick={() => { setGoogleConsentNotice(''); setGoogleConsentOpen(true) }} disabled={googleBusy || busy} />}
      {googleConsentOpen && <GoogleSignInConsentDialog
        open={googleConsentOpen}
        onOpenChange={(open) => { setGoogleConsentOpen(open); if (!open) setGoogleConsentNotice('') }}
        onCredential={(credential) => handleGoogleCredential(credential, true)}
        onError={(message) => { setError(message); setGoogleConsentOpen(false) }}
        busy={googleBusy || busy}
        notice={googleConsentNotice}
      />}
      {googleBusy && <p className="parent-form-message" role="status">Signing in with Google…</p>}
      <p className="parent-auth-switch">New to ParentSOS? <Link to="/register" state={{ from: location.state?.from }}>Create an account</Link></p>
      <p className="parent-api-note">Sign-in uses your secure ParentSOS session. If you have not verified your email, check your inbox or request a new verification email.</p>
    </ParentAuthCard>
  )
}
