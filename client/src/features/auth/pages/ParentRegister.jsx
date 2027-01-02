// Create account
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
import { RegistrationSocialOptions } from '../components/RegistrationSocialOptions'
import { GoogleAuthentication } from '../components/GoogleAuthentication'
import { GoogleSignInConsentDialog } from '../components/GoogleSignInConsentDialog'
import { registerParent } from '../services/parentAuthService'
import {
  getNewPasswordError,
  getRegistrationFieldErrors,
  newPasswordHint,
} from '../services/authFormValidation'
import { getRegistrationVerificationNavigation } from '../services/authNavigation'
import {
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'

export default function ParentRegister() {
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    confirmPassword: '',
  })
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [submitAttempted, setSubmitAttempted] = useState(false)
  const [serverFieldErrors, setServerFieldErrors] = useState({})
  const [googleBusy, setGoogleBusy] = useState(false)
  const [registrationConsentOpen, setRegistrationConsentOpen] = useState(false)

  const fieldErrors = {
    ...(submitAttempted
      ? getRegistrationFieldErrors(form, { requireConsent: false })
      : {}),
    ...serverFieldErrors,
  }
  const passwordValid = !getNewPasswordError(form.password)
  const confirmPasswordError =
    fieldErrors.confirmPassword ||
    (form.confirmPassword && form.password !== form.confirmPassword
      ? 'Your passwords do not match.'
      : '')

  // Update a field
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

  // Check the form
  function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setServerFieldErrors({})
    setSubmitAttempted(true)
    const validationErrors = getRegistrationFieldErrors(form, { requireConsent: false })
    if (Object.keys(validationErrors).length > 0) {
      setError('Please review the highlighted fields to continue.')
      return
    }
    setRegistrationConsentOpen(true)
  }

  // Create the account
  async function handleRegistrationConsent(consent) {
    if (busy) return
    setError('')
    setBusy(true)
    const toastId = showLoading(
      'Creating your account…',
      'Submitting your registration securely.',
    )
    try {
      const registration = {
        firstName: form.firstName,
        ...(form.lastName.trim() ? { lastName: form.lastName.trim() } : {}),
        email: form.email,
        password: form.password,
        ageConfirmed: consent.ageConfirmed,
        acceptTermsOfService: consent.acceptTermsOfService,
        acceptPrivacyPolicy: consent.acceptPrivacyPolicy,
      }
      await registerParent(registration)
      setRegistrationConsentOpen(false)
      updateToast(
        toastId,
        'success',
        'Registration Successful!',
        'Your ParentsOS account has been created. Email verification is required before sign-in.',
      )
      const verificationNavigation = getRegistrationVerificationNavigation(
        form.email,
        location.state?.from,
      )
      navigate(verificationNavigation.to, {
        replace: true,
        state: verificationNavigation.state,
      })
    } catch (requestError) {
      const details =
        requestError.details && typeof requestError.details === 'object'
          ? requestError.details
          : {}
      const allowedFieldNames = [
        'firstName',
        'lastName',
        'email',
        'password',
        'ageConfirmed',
        'acceptTermsOfService',
        'acceptPrivacyPolicy',
      ]
      const returnedFieldErrors = Object.fromEntries(
        allowedFieldNames
          .filter((name) => typeof details[name] === 'string')
          .map((name) => [name, details[name]]),
      )
      setServerFieldErrors(returnedFieldErrors)
      const otherDetails = Object.entries(details)
        .filter(
          ([name, value]) =>
            !allowedFieldNames.includes(name) && typeof value === 'string',
        )
        .map(([, value]) => value)
      const message =
        requestError.code === 'REGISTRATION_CONFLICT'
          ? 'This email may already be registered. Try signing in or use a different email address.'
          : [
              requestError.message ||
                'Your account could not be created. Please try again.',
              ...otherDetails,
            ]
              .filter(Boolean)
              .join(' ')
      setError(message)
      setRegistrationConsentOpen(false)
      updateToast(toastId, 'error', 'Registration Failed', message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <ParentAuthCard
      pageClassName="parent-auth-page-register"
      eyebrow="CREATE YOUR PARENTSOS ACCOUNT"
      title="A lighter mental load starts here."
      description=""
    >
      {/* Register form */}
      <form
        className="parent-auth-form register-form"
        onSubmit={handleSubmit}
        noValidate
        aria-busy={busy || googleBusy}
      >
        <fieldset className="registration-fields" disabled={busy || googleBusy}>
          <legend className="sr-only">Account details</legend>
          <label htmlFor="register-first-name">
            <span className="registration-label-text">
              First name{' '}
              <span className="registration-required-indicator" aria-hidden="true">
                *
              </span>
            </span>
            <div className="parent-auth-icon-field">
              <UserRound className="parent-field-icon" size={18} aria-hidden="true" />
              <input
                id="register-first-name"
                name="firstName"
                value={form.firstName}
                onChange={updateField}
                autoComplete="given-name"
                placeholder="e.g. Alex"
                aria-invalid={Boolean(fieldErrors.firstName)}
                aria-describedby={
                  fieldErrors.firstName ? 'register-first-name-error' : undefined
                }
                required
              />
            </div>
            {fieldErrors.firstName && (
              <small className="parent-field-error" id="register-first-name-error">
                {fieldErrors.firstName}
              </small>
            )}
          </label>
          <label htmlFor="register-last-name">
            Last name (optional)
            <div className="parent-auth-icon-field">
              <UserRound className="parent-field-icon" size={18} aria-hidden="true" />
              <input
                id="register-last-name"
                name="lastName"
                value={form.lastName}
                onChange={updateField}
                autoComplete="family-name"
                placeholder="e.g. Morgan"
                aria-invalid={Boolean(fieldErrors.lastName)}
                aria-describedby={
                  fieldErrors.lastName ? 'register-last-name-error' : undefined
                }
              />
            </div>
            {fieldErrors.lastName && (
              <small className="parent-field-error" id="register-last-name-error">
                {fieldErrors.lastName}
              </small>
            )}
          </label>
          <label htmlFor="register-email">
            <span className="registration-label-text">
              Email address{' '}
              <span className="registration-required-indicator" aria-hidden="true">
                *
              </span>
            </span>
            <div className="parent-auth-icon-field">
              <Mail className="parent-field-icon" size={18} aria-hidden="true" />
              <input
                id="register-email"
                type="email"
                name="email"
                value={form.email}
                onChange={updateField}
                autoComplete="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck="false"
                maxLength={254}
                placeholder="you@example.com"
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
                required
              />
            </div>
            {fieldErrors.email && (
              <small className="parent-field-error" id="register-email-error">
                {fieldErrors.email}
              </small>
            )}
          </label>
          <label htmlFor="register-password">
            <span className="registration-label-text">
              Password{' '}
              <span className="registration-required-indicator" aria-hidden="true">
                *
              </span>
            </span>
            <div className="parent-password-field">
              <LockKeyhole className="parent-field-icon" size={18} aria-hidden="true" />
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={form.password}
                onChange={updateField}
                autoComplete="new-password"
                maxLength={64}
                placeholder="Create a password"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby="register-password-hint"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                aria-controls="register-password"
                onClick={() => setShowPassword((value) => !value)}
              >
                {showPassword ? (
                  <EyeOff size={17} aria-hidden="true" />
                ) : (
                  <Eye size={17} aria-hidden="true" />
                )}
              </button>
            </div>
            <small
              className={
                fieldErrors.password
                  ? 'parent-field-error'
                  : passwordValid
                    ? 'parent-field-hint is-valid'
                    : 'parent-field-hint'
              }
              id="register-password-hint"
            >
              {fieldErrors.password ||
                (passwordValid
                  ? 'Your password meets the requirements.'
                  : newPasswordHint)}
            </small>
          </label>
          <label htmlFor="register-confirm-password">
            <span className="registration-label-text">
              Confirm password{' '}
              <span className="registration-required-indicator" aria-hidden="true">
                *
              </span>
            </span>
            <div className="parent-password-field">
              <LockKeyhole className="parent-field-icon" size={18} aria-hidden="true" />
              <input
                id="register-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={form.confirmPassword}
                onChange={updateField}
                autoComplete="new-password"
                maxLength={64}
                placeholder="Re-enter your password"
                aria-invalid={Boolean(confirmPasswordError)}
                aria-describedby={
                  confirmPasswordError ? 'register-confirm-password-error' : undefined
                }
                required
              />
              <button
                type="button"
                aria-label={
                  showConfirmPassword
                    ? 'Hide confirmation password'
                    : 'Show confirmation password'
                }
                aria-pressed={showConfirmPassword}
                aria-controls="register-confirm-password"
                onClick={() => setShowConfirmPassword((value) => !value)}
              >
                {showConfirmPassword ? (
                  <EyeOff size={17} aria-hidden="true" />
                ) : (
                  <Eye size={17} aria-hidden="true" />
                )}
              </button>
            </div>
            {confirmPasswordError && (
              <small className="parent-field-error" id="register-confirm-password-error">
                {confirmPasswordError}
              </small>
            )}
          </label>
        </fieldset>
        {error && (
          <p className="parent-form-message is-error" role="alert">
            {error}
          </p>
        )}
        <button
          className="button parent-submit"
          type="submit"
          disabled={busy || googleBusy}
        >
          {busy ? 'Creating account…' : 'Create account'}{' '}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
      </form>
      <RegistrationSocialOptions disabled={busy || googleBusy}>
        <GoogleAuthentication disabled={busy} onBusyChange={setGoogleBusy} />
      </RegistrationSocialOptions>
      {registrationConsentOpen && (
        <GoogleSignInConsentDialog
          open={registrationConsentOpen}
          onOpenChange={setRegistrationConsentOpen}
          onAccept={handleRegistrationConsent}
          busy={busy}
        />
      )}
      <p className="parent-auth-switch">
        Already have an account?{' '}
        <Link to="/login" state={{ from: location.state?.from }}>Sign in</Link>
      </p>
    </ParentAuthCard>
  )
}
