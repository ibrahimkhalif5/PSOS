import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { getAuthenticatedAccount, loginAccount, resendVerificationEmail } from '../services/parentAuthService'
import { Loading } from '../../../components/common/Loading'
import { showLoading, showWarning, updateToast } from '../../../components/ui/notifications/toastService'

function getParentReturnPath(from) {
  if (from?.pathname !== '/parent' && !from?.pathname?.startsWith('/parent/')) return '/parent/dashboard'
  return `${from.pathname}${from.search || ''}${from.hash || ''}`
}

export default function ParentLogin() {
  const navigate = useNavigate()
  const location = useLocation()
  const sessionExpired = location.state?.sessionExpired
  const skipSessionCheck = location.state?.parentSessionCheckedUnauthenticated === true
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
    setError('')
    setVerificationRequired(false)
    setVerificationNotice('')
    setBusy(true)
    const toastId = showLoading('Signing in…', 'Checking your ParentSOS account.')
    try {
      await loginAccount({ email, password })
      updateToast(toastId, 'success', 'Login Successful', 'Welcome back to ParentSOS.')
      const returnTo = getParentReturnPath(location.state?.from)
      navigate(returnTo, { replace: true })
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      const message = [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      if (requestError.code === 'EMAIL_NOT_VERIFIED') {
        setVerificationRequired(true)
        setVerificationNotice('Your email address must be verified before you can sign in.')
        updateToast(toastId, 'warning', 'Action Required', 'Please complete your email verification.')
      } else {
        const description = requestError.code === 'INVALID_CREDENTIALS'
          ? 'Invalid email or password. Please try again.'
          : message
        updateToast(toastId, 'error', 'Login Failed', description)
      }
    } finally {
      setBusy(false)
    }
  }

  async function resendVerification() {
    setError('')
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

  return (
    <ParentAuthCard eyebrow="Welcome back" title="Sign in to your family space." description="Pick up where your family left off.">
      <form className="parent-auth-form" onSubmit={handleSubmit}>
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required /></label>
        <label>Password<div className="parent-password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        <div className="parent-login-options"><span className="parent-session-note">Secure session · expires after 24 hours</span><Link className="text-button" to="/forgot-password" state={{ email }}>Forgot password?</Link></div>
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        {verificationNotice && <p className="parent-form-message is-success" role="status">{verificationNotice}</p>}
        {verificationRequired && <button className="text-button" type="button" onClick={resendVerification} disabled={resendBusy || !email.trim()}>{resendBusy ? 'Sending…' : 'Resend verification email'}</button>}
        <button className="button parent-submit" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} /></button>
      </form>
      <p className="parent-auth-switch">New to ParentSOS? <Link to="/register">Create an account</Link></p>
      <p className="parent-api-note">Sign-in uses your secure ParentSOS session. If you have not verified your email, check your inbox or request a new verification email.</p>
    </ParentAuthCard>
  )
}
