// Reset password
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Circle, Clock3, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { PasswordResetPage } from '../components/PasswordResetPage'
import { completePasswordReset } from '../services/parentAuthService'
import { getNewPasswordError, getNewPasswordRules } from '../services/authFormValidation'
import {
  isValidPasswordResetToken,
  resolvePasswordResetToken,
} from '../services/passwordResetToken'
import { showSuccess } from '../../../components/ui/notifications/toastService'

const back = { backTo: '/login', backLabel: 'Back to Sign In' }
const rules = [
  ['length', '8 to 32 characters'],
  ['letter', 'A letter'],
  ['number', 'A number'],
  ['special', 'A special character, like !'],
]

// Password box
function PasswordField({ id, label, value, onChange, disabled, describedBy }) {
  const [visible, setVisible] = useState(false)
  return (
    <>
      <label className="auth-photo-label" htmlFor={id}>
        {label}
      </label>
      <div className="auth-photo-field">
        <LockKeyhole size={20} aria-hidden="true" />
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="new-password"
          minLength={8}
          maxLength={64}
          aria-describedby={describedBy}
          required
          disabled={disabled}
        />
        <button
          type="button"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <EyeOff size={20} aria-hidden="true" />
          ) : (
            <Eye size={20} aria-hidden="true" />
          )}
        </button>
      </div>
    </>
  )
}

export default function ResetPassword() {
  const navigate = useNavigate()
  const { token: pathToken = '' } = useParams()
  const [searchParams] = useSearchParams()
  const token = resolvePasswordResetToken(searchParams, pathToken)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [linkRefused, setLinkRefused] = useState(false)
  const met = getNewPasswordRules(password)

  // Save new password
  async function submit(event) {
    event.preventDefault()
    const passwordError =
      getNewPasswordError(password) ||
      (password !== confirmPassword ? 'Your passwords do not match.' : '')
    setError(passwordError)
    if (passwordError) return

    setBusy(true)
    try {
      await completePasswordReset(token, password)
      showSuccess('Password Reset', 'Sign in with your new password.')
      navigate('/login', { replace: true, state: { passwordReset: true } })
    } catch (requestError) {
      if (requestError.code === 'INVALID_PASSWORD_RESET_TOKEN') {
        setLinkRefused(true)
        return
      }
      const details = requestError.details
        ? Object.values(requestError.details).join(' ')
        : ''
      setError([requestError.message, details].filter(Boolean).join(' '))
    } finally {
      setBusy(false)
    }
  }

  if (linkRefused || !isValidPasswordResetToken(token))
    return (
      <PasswordResetPage
        {...back}
        step={1}
        icon={Clock3}
        tone="yellow"
        title="This link no longer works"
        lead="Reset links work once and only for a short time. Ask for a new one and we’ll email it to you."
      >
        <Link className="auth-photo-button" to="/forgot-password">
          Send me a new link <ArrowRight size={20} aria-hidden="true" />
        </Link>
      </PasswordResetPage>
    )

  return (
    <PasswordResetPage
      {...back}
      step={2}
      title="Choose a new password"
      lead="You’ll use it the next time you sign in."
    >
      {/* New password form */}
      <form onSubmit={submit} noValidate>
        <PasswordField
          id="new-password"
          label="New password"
          value={password}
          onChange={setPassword}
          disabled={busy}
          describedBy="new-password-rules"
        />
        <ul className="auth-photo-rules" id="new-password-rules">
          {rules.map(([rule, label]) => (
            <li className={met[rule] ? 'is-met' : ''} key={rule}>
              {met[rule] ? (
                <Check size={18} aria-hidden="true" />
              ) : (
                <Circle size={18} aria-hidden="true" />
              )}
              <span>
                {label}
                {met[rule] && <span className="auth-photo-hidden"> (done)</span>}
              </span>
            </li>
          ))}
        </ul>
        <PasswordField
          id="confirm-password"
          label="Type it again"
          value={confirmPassword}
          onChange={setConfirmPassword}
          disabled={busy}
        />
        {error && (
          <p className="auth-photo-message is-error" role="alert">
            {error}
          </p>
        )}
        <button className="auth-photo-button" type="submit" disabled={busy}>
          {busy ? (
            'Saving…'
          ) : (
            <>
              Save new password <ArrowRight size={20} aria-hidden="true" />
            </>
          )}
        </button>
      </form>
    </PasswordResetPage>
  )
}
