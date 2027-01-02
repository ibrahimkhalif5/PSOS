// Verify email
import { useEffect, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowRight, MailCheck } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { resendVerificationEmail, verifyEmail } from '../services/parentAuthService'
import {
  dismissToast,
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'

export default function VerifyEmail() {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') || ''
  const [email, setEmail] = useState(searchParams.get('email') || '')
  const [status, setStatus] = useState(token ? 'checking' : 'waiting')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!token) return undefined
    let active = true
    const toastId = showLoading(
      'Verifying your email…',
      'Checking your verification link.',
    )
    verifyEmail(token)
      .then(() => {
        if (active) {
          setStatus('success')
          setMessage('Your email address has been verified. You can now sign in.')
          updateToast(
            toastId,
            'success',
            'Email Verified',
            'Your ParentsOS email address is confirmed.',
          )
        }
      })
      .catch((error) => {
        if (active) {
          setStatus('error')
          setMessage(error.message)
          updateToast(toastId, 'error', 'Email Verification Failed', error.message)
        }
      })
    return () => {
      active = false
      dismissToast(toastId)
    }
  }, [token])

  // Resend email
  async function resend(event) {
    event.preventDefault()
    setMessage('')
    setBusy(true)
    const toastId = showLoading(
      'Requesting verification email…',
      'Submitting your verification request.',
    )
    try {
      const result = await resendVerificationEmail(email.trim())
      setMessage(result.message)
      setStatus('waiting')
      updateToast(toastId, 'info', 'Verification Request Received', result.message)
    } catch (error) {
      const details = error.details ? Object.values(error.details).join(' ') : ''
      const errorMessage = [error.message, details].filter(Boolean).join(' ')
      setMessage(errorMessage)
      updateToast(toastId, 'error', 'Verification Request Failed', errorMessage)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ParentAuthCard
      eyebrow="Email verification"
      title={status === 'success' ? 'Email verified.' : 'Check your email.'}
      description={
        status === 'checking'
          ? 'We’re checking your verification link.'
          : 'Email verification is required before you can sign in to ParentsOS.'
      }
    >
      {status === 'checking' && (
        <p className="parent-form-message" role="status">Verifying your link…</p>
      )}
      {status === 'success' && (
        <div className="parent-auth-form">
          <p className="parent-form-message is-success" role="status">
            <MailCheck size={16} /> {message}
          </p>
          <Link
            className="button parent-submit parent-auth-link-button"
            to="/login"
            state={{ from: location.state?.from }}
          >
            {location.state?.from?.pathname === '/accept-invitation'
              ? 'Sign in to accept invitation'
              : 'Sign in'}{' '}
            <ArrowRight size={16} />
          </Link>
        </div>
      )}
      {status !== 'checking' && status !== 'success' && (
        // Resend form
        <form className="parent-auth-form" onSubmit={resend}>
          {status === 'error' && (
            <p className="parent-form-message is-error" role="alert">
              {message}
            </p>
          )}
          {searchParams.get('registered') === '1' && status === 'waiting' && (
            <p className="parent-form-message is-success" role="status">
              Your account was created. Email verification is required before sign-in. If
              no message arrives, check that email delivery is configured and request a
              resend.
            </p>
          )}
          {status === 'waiting' && message && (
            <p className="parent-form-message is-success" role="status">
              {message}
            </p>
          )}
          {location.state?.from?.pathname === '/accept-invitation' && (
            <p className="parent-api-note">
              Keep this invitation tab open. Open the verification link from your email in
              a separate tab, then return here and sign in to accept the invitation.
            </p>
          )}
          <label>
            Email address
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>
          <button className="button parent-submit" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Resend verification email'} <ArrowRight size={16} />
          </button>
        </form>
      )}
      <p className="parent-auth-switch">
        <Link to="/login" state={{ from: location.state?.from }}>Back to Sign In</Link>
      </p>
    </ParentAuthCard>
  )
}
