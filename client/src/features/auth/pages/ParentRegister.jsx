import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { RegistrationSocialOptions } from '../components/RegistrationSocialOptions'
import { registerParent, signInWithGoogle } from '../services/parentAuthService'
import { areRegistrationConfirmationsComplete, getPasswordCharacterCount, getRegistrationFieldErrors, updateRegistrationConfirmation } from '../services/authFormValidation'
import { getParentReturnPath, getRegistrationVerificationNavigation } from '../services/authNavigation'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'

export default function ParentRegister() {
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '', ageConfirmed: false, acceptTermsOfService: false, acceptPrivacyPolicy: false })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [serverFieldErrors, setServerFieldErrors] = useState({})
  const [googleBusy, setGoogleBusy] = useState(false)

  const confirmationsComplete = areRegistrationConfirmationsComplete(form)
  const fieldErrors = {
    ...(submitAttempted ? getRegistrationFieldErrors(form) : {}),
    ...serverFieldErrors,
  }
  const passwordLength = getPasswordCharacterCount(form.password)
  const passwordLengthValid = passwordLength >= 8 && passwordLength <= 32
  const confirmPasswordError = fieldErrors.confirmPassword || (
    form.confirmPassword && form.password !== form.confirmPassword
      ? 'Your passwords do not match.'
      : ''
  )

  function updateField(event) {
    const { name, value, checked, type } = event.target
    setForm((current) => ({ ...current, [name]: type === 'checkbox' ? checked : value }))
    setError('')
    setServerFieldErrors((current) => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  function updateConfirmation(event) {
    const { name, checked } = event.target
    setForm((current) => updateRegistrationConfirmation(current, name, checked))
    if (!checked) {
      setError('')
      setSubmitAttempted(false)
      setServerFieldErrors({})
      setShowPassword(false)
      setShowConfirmPassword(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setServerFieldErrors({})
    setSubmitAttempted(true)
    const validationErrors = getRegistrationFieldErrors(form)
    if (Object.keys(validationErrors).length > 0) {
      setError('Please review the highlighted fields to continue.')
      return
    }

    setBusy(true)
    const toastId = showLoading('Creating your account…', 'Submitting your registration securely.')
    try {
      const registration = {
        firstName: form.firstName,
        ...(form.lastName.trim() ? { lastName: form.lastName.trim() } : {}),
        email: form.email,
        password: form.password,
        ageConfirmed: form.ageConfirmed,
        acceptTermsOfService: form.acceptTermsOfService,
        acceptPrivacyPolicy: form.acceptPrivacyPolicy,
      }
      await registerParent(registration)
      updateToast(toastId, 'success', 'Registration Successful!', 'Your ParentSOS account has been created. Email verification is required before sign-in.')
      const verificationNavigation = getRegistrationVerificationNavigation(form.email, location.state?.from)
      navigate(verificationNavigation.to, { replace: true, state: verificationNavigation.state })
    } catch (requestError) {
      const details = requestError.details && typeof requestError.details === 'object'
        ? requestError.details
        : {}
      const allowedFieldNames = ['firstName', 'lastName', 'email', 'password', 'ageConfirmed', 'acceptTermsOfService', 'acceptPrivacyPolicy']
      const returnedFieldErrors = Object.fromEntries(allowedFieldNames
        .filter((name) => typeof details[name] === 'string')
        .map((name) => [name, details[name]]))
      setServerFieldErrors(returnedFieldErrors)
      const otherDetails = Object.entries(details)
        .filter(([name, value]) => !allowedFieldNames.includes(name) && typeof value === 'string')
        .map(([, value]) => value)
      const message = requestError.code === 'REGISTRATION_CONFLICT'
        ? 'This email may already be registered. Try signing in or use a different email address.'
        : [requestError.message || 'Your account could not be created. Please try again.', ...otherDetails].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Registration Failed', message)
    } finally {
      setBusy(false)
    }
  }

  async function handleGoogleCredential(credential) {
    if (busy || googleBusy) return
    setError('')
    if (!form.ageConfirmed || !form.acceptTermsOfService || !form.acceptPrivacyPolicy) {
      const message = 'Confirm your age and accept both policies before creating an account with Google.'
      setError(message)
      showError('Consent Required', message)
      return
    }

    setGoogleBusy(true)
    const toastId = showLoading('Creating your account…', 'Verifying your Google account and required consent.')
    try {
      const result = await signInWithGoogle({
        credential,
        ageConfirmed: true,
        acceptTermsOfService: true,
        acceptPrivacyPolicy: true,
      })
      updateToast(toastId, 'success', result.isNewUser ? 'Account Created' : 'Signed In', result.isNewUser ? 'Your verified Google account is ready.' : 'Welcome back to ParentSOS.')
      navigate(getParentReturnPath(location.state?.from), { replace: true })
    } catch (requestError) {
      const details = requestError.details && typeof requestError.details === 'object'
        ? Object.values(requestError.details).join(' ')
        : ''
      const message = requestError.code === 'GOOGLE_ACCOUNT_CONFLICT'
        ? 'This email is already associated with a different ParentSOS sign-in method. Sign in with that account; linking is not available.'
        : requestError.code === 'GOOGLE_SIGN_IN_UNAVAILABLE'
          ? 'Google sign-in is temporarily unavailable. Check backend Google and consent-policy configuration.'
          : [requestError.message, details].filter(Boolean).join(' ')
      setError(message)
      updateToast(toastId, 'error', 'Google Registration Failed', message)
    } finally {
      setGoogleBusy(false)
    }
  }

  return (
    <ParentAuthCard pageClassName="parent-auth-page-register" eyebrow="CREATE YOUR PARENTSOS ACCOUNT" title="A lighter mental load starts here." description="">
      <form className="parent-auth-form register-form" onSubmit={handleSubmit} noValidate aria-busy={busy || googleBusy}>
        <fieldset className="registration-fields" disabled={busy || googleBusy}>
          <legend className="sr-only">Account details</legend>
          <label htmlFor="register-first-name"><span className="registration-label-text">First name <span className="registration-required-indicator" aria-hidden="true">*</span></span><input id="register-first-name" name="firstName" value={form.firstName} onChange={updateField} autoComplete="given-name" placeholder="e.g. Alex" aria-invalid={Boolean(fieldErrors.firstName)} aria-describedby={fieldErrors.firstName ? 'register-first-name-error' : undefined} required />{fieldErrors.firstName && <small className="parent-field-error" id="register-first-name-error">{fieldErrors.firstName}</small>}</label>
          <label htmlFor="register-last-name">Last name (optional)<input id="register-last-name" name="lastName" value={form.lastName} onChange={updateField} autoComplete="family-name" placeholder="e.g. Morgan" aria-invalid={Boolean(fieldErrors.lastName)} aria-describedby={fieldErrors.lastName ? 'register-last-name-error' : undefined} />{fieldErrors.lastName && <small className="parent-field-error" id="register-last-name-error">{fieldErrors.lastName}</small>}</label>
          <label htmlFor="register-email"><span className="registration-label-text">Email address <span className="registration-required-indicator" aria-hidden="true">*</span></span><input id="register-email" type="email" name="email" value={form.email} onChange={updateField} autoComplete="email" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck="false" maxLength={254} placeholder="you@example.com" aria-invalid={Boolean(fieldErrors.email)} aria-describedby={fieldErrors.email ? 'register-email-error' : undefined} required />{fieldErrors.email && <small className="parent-field-error" id="register-email-error">{fieldErrors.email}</small>}</label>
          <label htmlFor="register-password"><span className="registration-label-text">Password <span className="registration-required-indicator" aria-hidden="true">*</span></span><div className="parent-password-field"><input id="register-password" type={showPassword ? 'text' : 'password'} name="password" value={form.password} onChange={updateField} autoComplete="new-password" maxLength={64} placeholder="Create a password" aria-invalid={Boolean(fieldErrors.password)} aria-describedby="register-password-hint" required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} aria-controls="register-password" onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div><small className={fieldErrors.password ? 'parent-field-error' : passwordLengthValid && form.password ? 'parent-field-hint is-valid' : 'parent-field-hint'} id="register-password-hint">{fieldErrors.password || (passwordLengthValid && form.password ? 'Password meets the 8–32 character requirement.' : 'Use 8–32 characters.')}</small></label>
          <label htmlFor="register-confirm-password"><span className="registration-label-text">Confirm password <span className="registration-required-indicator" aria-hidden="true">*</span></span><div className="parent-password-field"><input id="register-confirm-password" type={showConfirmPassword ? 'text' : 'password'} name="confirmPassword" value={form.confirmPassword} onChange={updateField} autoComplete="new-password" maxLength={64} placeholder="Re-enter your password" aria-invalid={Boolean(confirmPasswordError)} aria-describedby={confirmPasswordError ? 'register-confirm-password-error' : undefined} required /><button type="button" aria-label={showConfirmPassword ? 'Hide confirmation password' : 'Show confirmation password'} aria-pressed={showConfirmPassword} aria-controls="register-confirm-password" onClick={() => setShowConfirmPassword((value) => !value)}>{showConfirmPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}</button></div>{confirmPasswordError && <small className="parent-field-error" id="register-confirm-password-error">{confirmPasswordError}</small>}</label>
        </fieldset>
        <section className="registration-consent" aria-label="Required age and policy confirmations">
          <label className="parent-checkbox registration-consent-option"><input type="checkbox" name="ageConfirmed" checked={form.ageConfirmed} onChange={updateConfirmation} disabled={busy || googleBusy} required /><span>I'm 18 or older.</span></label>
          <label className="parent-checkbox registration-consent-option"><input type="checkbox" name="legalConsent" checked={form.acceptTermsOfService && form.acceptPrivacyPolicy} onChange={updateConfirmation} disabled={busy || googleBusy} required /><span>I agree to the <Link to={{ pathname: '/terms-of-service', search: '?returnTo=%2Fregister' }} target="_blank" rel="noopener noreferrer">Terms of Use</Link> and have read the <Link to={{ pathname: '/privacy-policy', search: '?returnTo=%2Fregister' }} target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.</span></label>
        </section>
        {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
        <button className="button parent-submit" type="submit" disabled={busy || googleBusy || !confirmationsComplete}>{busy ? 'Creating account…' : 'Create account'} <ArrowRight size={16} aria-hidden="true" /></button>
      </form>
      <RegistrationSocialOptions onGoogleCredential={handleGoogleCredential} disabled={busy || googleBusy} />
      <p className="parent-auth-switch">Already have an account? <Link to="/login" state={{ from: location.state?.from }}>Sign in</Link></p>
    </ParentAuthCard>
  )
}
