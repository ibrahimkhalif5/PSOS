import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { completePasswordReset } from '../services/parentAuthService'
import { isValidPasswordResetToken, resolvePasswordResetToken } from '../services/passwordResetToken'
import { showLoading, updateToast } from '../../../components/ui/notifications/toastService'

export default function ResetPassword() {
  const navigate = useNavigate()
  const { token: pathToken = '' } = useParams()
  const [searchParams] = useSearchParams()
  const token = resolvePasswordResetToken(searchParams, pathToken)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (!isValidPasswordResetToken(token)) {
      setError('This password reset link is missing a valid token. Request a new link and try again.')
      return
    }
    if (Array.from(password).length < 8 || Array.from(password).length > 32) {
      setError('Use a password between 8 and 32 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Your passwords do not match.')
      return
    }

    setBusy(true)
    const toastId = showLoading('Resetting your password…', 'Validating your single-use reset link.')
    try {
      await completePasswordReset(token, password)
      updateToast(toastId, 'success', 'Password Reset', 'Sign in with your new password.')
      navigate('/login', { replace: true, state: { passwordReset: true } })
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      const message = requestError.code === 'INVALID_PASSWORD_RESET_TOKEN'
        ? 'This password reset link is invalid, expired, or has already been used. Request a new one.'
        : [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Password Could Not Be Reset', message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ParentAuthCard eyebrow="Choose a new password" title="Reset your password." description="Choose a new password for your ParentSOS account. Reset links are single-use and expire." backTo="/login" backLabel="Back to Sign In">
      <form className="parent-auth-form" onSubmit={submit}>
        <label>New password<div className="parent-password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={64} required disabled={busy} /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div><small>8–32 characters.</small></label>
        <label>Confirm new password<div className="parent-password-field"><input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={64} required disabled={busy} /><button type="button" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'} onClick={() => setShowConfirmPassword((value) => !value)}>{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        {!token && <p className="parent-form-message is-error" role="alert">This reset link does not contain a token. Request a new password reset link.</p>}
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        <button className="button parent-submit" type="submit" disabled={busy || !token}>{busy ? 'Resetting…' : 'Reset password'} <ArrowRight size={16} /></button>
      </form>
      <p className="parent-auth-switch"><Link to="/login">Back to Sign In</Link></p>
    </ParentAuthCard>
  )
}
