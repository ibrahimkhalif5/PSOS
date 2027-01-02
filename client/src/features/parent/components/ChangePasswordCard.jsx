// Change password
import { useState } from 'react'
import { LockKeyhole, MailCheck } from 'lucide-react'
import { requestPasswordReset } from '../../auth/services/parentAuthService'

export function ChangePasswordCard({ email, registrationMethod }) {
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function sendLink() {
    if (busy || !email) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await requestPasswordReset(email)
      if (sent)
        setNotice('Done. If you just asked for one, use the link you already have.')
      setSent(true)
    } catch (requestError) {
      setError(
        requestError.code === 'PASSWORD_RESET_RATE_LIMITED'
          ? 'You’ve asked for several links. Please wait a while, then try again.'
          : 'We couldn’t send the link. Check your connection and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  // People who sign in with Google have no ParentsOS password to change.
  if (registrationMethod !== 'email_password') return null

  return (
    <section
      className="parent-panel settings-card"
      aria-labelledby="change-password-title"
    >
      <div className="settings-card-heading">
        <span className="settings-tile is-yellow">
          <LockKeyhole size={23} aria-hidden="true" />
        </span>
        <div>
          <h2 id="change-password-title">Password & security</h2>
          <p>
            We’ll email you a secure link to choose a new password. You’ll then sign in
            again with the new one.
          </p>
        </div>
      </div>
      <div role="status">
        {sent && (
          <p className="settings-sent">
            <MailCheck size={20} aria-hidden="true" />
            <span>
              <b>Check your email</b>We’re sending a link to {email}. Can’t see it? Look
              in your spam or junk folder.
            </span>
          </p>
        )}
        {notice && <p className="settings-hint">{notice}</p>}
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <button
        className="settings-button"
        type="button"
        onClick={sendLink}
        disabled={busy || !email}
      >
        {busy ? 'Sending…' : sent ? 'Send it again' : 'Change password'}
      </button>
    </section>
  )
}
