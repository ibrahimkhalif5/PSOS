// Forgot password
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ArrowRight, Mail, MailCheck } from 'lucide-react'
import { PasswordResetPage } from '../components/PasswordResetPage'
import { requestPasswordReset } from '../services/parentAuthService'
import {
  getContextualBackLabel,
  getSafeInternalLocation,
} from '../../../services/navigationContext'

export default function ForgotPassword() {
  const location = useLocation()
  const returnTo = getSafeInternalLocation(location.state?.returnTo, '/login')
  const [email, setEmail] = useState(() =>
    typeof location.state?.email === 'string' ? location.state.email : '',
  )
  const [sentTo, setSentTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const back = {
    backTo: returnTo,
    backLabel: getContextualBackLabel(returnTo, '/login'),
    backState: location.state?.returnState,
  }

  // Send reset email
  async function send(address) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await requestPasswordReset(address)
      if (sentTo)
        setNotice(
          'Done. If there’s an account with that email, a new link is on its way.',
        )
      setSentTo(address)
    } catch (requestError) {
      const details = requestError.details
        ? Object.values(requestError.details).join(' ')
        : ''
      setError([requestError.message, details].filter(Boolean).join(' '))
    } finally {
      setBusy(false)
    }
  }

  const messages = (
    <>
      {error && (
        <p className="auth-photo-message is-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="auth-photo-message" role="status">
          {notice}
        </p>
      )}
    </>
  )

  if (sentTo)
    return (
      <PasswordResetPage
        {...back}
        step={1}
        icon={MailCheck}
        title="Check your email"
        lead={
          <>
            If there’s an account for <b>{sentTo}</b>, a reset link is on its way. Open it
            to choose a new password.
          </>
        }
      >
        {messages}
        <button
          className="auth-photo-button"
          type="button"
          disabled={busy}
          onClick={() => send(sentTo)}
        >
          {busy ? 'Sending…' : 'Send it again'}
        </button>
        <button
          className="auth-photo-button is-plain"
          type="button"
          disabled={busy}
          onClick={() => {
            setSentTo('')
            setNotice('')
            setError('')
          }}
        >
          Use a different email
        </button>
        <p className="auth-photo-hint">
          <Mail size={20} aria-hidden="true" />
          Can’t see it? Look in your spam or junk folder.
        </p>
      </PasswordResetPage>
    )

  return (
    <PasswordResetPage
      {...back}
      step={1}
      title="Forgot your password?"
      lead="No problem. Enter the email you signed up with and we’ll send you a link to reset it."
    >
      {/* Email form */}
      <form
        onSubmit={(event) => {
          event.preventDefault()
          send(email.trim())
        }}
      >
        <label className="auth-photo-label" htmlFor="forgot-email">Email address</label>
        <div className="auth-photo-field">
          <Mail size={20} aria-hidden="true" />
          <input
            id="forgot-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            maxLength={254}
            required
            disabled={busy}
          />
        </div>
        {messages}
        <button className="auth-photo-button" type="submit" disabled={busy}>
          {busy ? (
            'Sending…'
          ) : (
            <>
              Send reset link <ArrowRight size={20} aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </PasswordResetPage>
  )
}
