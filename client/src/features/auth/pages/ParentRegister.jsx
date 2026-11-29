import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { registerParent } from '../services/parentAuthService'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'

export default function ParentRegister() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '', ageConfirmed: false, acceptTermsOfService: false, acceptPrivacyPolicy: false })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function updateField(event) {
    const { name, value, checked, type } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const reject = (message) => {
      setError(message)
      showError('Registration Failed', message)
    }
    if (form.password.length < 8 || form.password.length > 32) return reject('Use a password between 8 and 32 characters.')
    if (form.password !== form.confirmPassword) return reject('Your passwords do not match.')
    if (!form.ageConfirmed) return reject('Please confirm that you are 18 or older.')
    if (!form.acceptTermsOfService) return reject('Please accept the Terms of Service before creating your account.')
    if (!form.acceptPrivacyPolicy) return reject('Please acknowledge the Privacy Policy before creating your account.')

    setBusy(true)
    const toastId = showLoading('Creating your account…', 'Submitting your registration securely.')
    try {
      const registration = {
        firstName: form.firstName,
        lastName: form.lastName,
        email: form.email,
        password: form.password,
        ageConfirmed: form.ageConfirmed,
        acceptTermsOfService: form.acceptTermsOfService,
        acceptPrivacyPolicy: form.acceptPrivacyPolicy,
      }
      await registerParent(registration)
      updateToast(toastId, 'success', 'Registration Successful!', 'Your ParentSOS account has been created. Email verification is required before sign-in.')
      navigate(`/verify-email?registered=1&email=${encodeURIComponent(form.email.trim())}`, { replace: true })
    } catch (requestError) {
      const details = requestError.details ? Object.values(requestError.details).join(' ') : ''
      const message = requestError.code === 'REGISTRATION_CONFLICT'
        ? 'This email may already be registered. Try signing in or use a different email address.'
        : [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Registration Failed', message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ParentAuthCard eyebrow="A calmer family rhythm starts here" title="Create your ParentSOS account." description="ParentSOS helps parents organize school updates, family responsibilities and important dates in one thoughtful place.">
      <form className="parent-auth-form register-form" onSubmit={handleSubmit}>
        <section className="age-verification" aria-labelledby="age-verification-title">
          <div className="age-verification-heading"><ShieldCheck size={19} /><b id="age-verification-title">Age verification</b></div>
          <label className="parent-checkbox age-checkbox"><input type="checkbox" name="ageConfirmed" checked={form.ageConfirmed} onChange={updateField} /> I confirm that I am 18 years of age or older and eligible to create a ParentSOS account.</label>
          {!form.ageConfirmed && <p className="age-help" role="status">ParentSOS accounts are currently available only to individuals aged 18 and above.</p>}
        </section>
        <fieldset className="registration-fields" disabled={!form.ageConfirmed || busy}>
          <legend className="sr-only">Account details</legend>
          <label>First name<input name="firstName" value={form.firstName} onChange={updateField} autoComplete="given-name" required /></label>
          <label>Last name<input name="lastName" value={form.lastName} onChange={updateField} autoComplete="family-name" required /></label>
          <label>Email address<input type="email" name="email" value={form.email} onChange={updateField} autoComplete="email" maxLength={254} required /></label>
          <label>Password<div className="parent-password-field"><input type={showPassword ? 'text' : 'password'} name="password" value={form.password} onChange={updateField} autoComplete="new-password" minLength={8} maxLength={32} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div><small>8–32 characters.</small></label>
          <label>Confirm password<div className="parent-password-field"><input type={showConfirmPassword ? 'text' : 'password'} name="confirmPassword" value={form.confirmPassword} onChange={updateField} autoComplete="new-password" minLength={8} maxLength={32} required /><button type="button" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'} onClick={() => setShowConfirmPassword((value) => !value)}>{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        </fieldset>
        <label className="parent-checkbox legal-checkbox"><input type="checkbox" name="acceptTermsOfService" checked={form.acceptTermsOfService} onChange={updateField} /> <span>I accept the ParentSOS <Link to="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Service</Link>.</span></label>
        <label className="parent-checkbox legal-checkbox privacy-checkbox"><input type="checkbox" name="acceptPrivacyPolicy" checked={form.acceptPrivacyPolicy} onChange={updateField} /> <span>I have read and understood the ParentSOS <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link> and understand how my personal information may be collected, used and protected.</span></label>
        <p className="privacy-acknowledgement-note">This acknowledgement records that you reviewed the policy. It does not authorize Gmail or calendar access or grant consent to unrelated uses.</p>
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        <button className="button parent-submit" type="submit" disabled={busy || !form.ageConfirmed || !form.acceptTermsOfService || !form.acceptPrivacyPolicy}>{busy ? 'Creating account…' : 'Create account'} <ArrowRight size={16} /></button>
      </form>
      <p className="parent-auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      <p className="parent-api-note">After registration, verify your email address before signing in. Registration is available when the backend has current approved policy versions configured.</p>
    </ParentAuthCard>
  )
}
