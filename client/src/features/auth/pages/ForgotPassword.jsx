import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Mail } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { requestPasswordReset } from '../services/parentAuthService'
import { showLoading, updateToast } from '../../../components/ui/notifications/toastService'
import { getContextualBackLabel, getSafeInternalLocation } from '../../../services/navigationContext'

export default function ForgotPassword() {
  const location = useLocation()
  const returnTo = getSafeInternalLocation(location.state?.returnTo, '/login')
  const returnLabel = getContextualBackLabel(returnTo, '/login')
  const returnNavigationState = location.state?.returnState
  const [email, setEmail] = useState(() => typeof location.state?.email === 'string' ? location.state.email : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading('Requesting password reset…', 'Submitting your request securely.')
    try {
      await requestPasswordReset(email.trim())
      const message = 'Your request was received. If this is an eligible password account and email delivery is configured, a reset email may arrive shortly.'
      setNotice(message)
      updateToast(toastId, 'info', 'Reset Request Received', 'Email delivery is not confirmed by the generic response.')
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      const message = [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Reset Request Failed', message)
    } finally {
      setBusy(false)
    }
  }

  return (
      <ParentAuthCard eyebrow="Account help" title="Forgot your password?" description="Request a single-use password reset link for an eligible ParentSOS email account." backTo={returnTo} backLabel={returnLabel} backState={returnNavigationState}>
      <form className="parent-auth-form" onSubmit={submit}>
        <label>Email address<div className="parent-auth-icon-field"><Mail className="parent-field-icon" size={18} aria-hidden="true" /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required disabled={busy} /></div></label>
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        {notice && <p className="parent-form-message" role="status">{notice}</p>}
        <button className="button parent-submit" type="submit" disabled={busy}>{busy ? 'Requesting…' : 'Send reset link'} <ArrowRight size={16} /></button>
      </form>
      <p className="parent-api-note">For privacy, the response does not confirm whether the email address has an eligible account.</p>
      <p className="parent-auth-switch"><Link to={returnTo} state={returnNavigationState}>{returnLabel}</Link></p>
    </ParentAuthCard>
  )
}
