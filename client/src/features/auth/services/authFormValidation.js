const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const emptyRegistrationFields = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  confirmPassword: '',
}

export function areRegistrationConfirmationsComplete(form) {
  return Boolean(
    form.ageConfirmed && form.acceptTermsOfService && form.acceptPrivacyPolicy,
  )
}

export function updateRegistrationConfirmation(form, confirmation, checked) {
  const consentUpdates =
    confirmation === 'ageConfirmed'
      ? { ageConfirmed: checked }
      : { acceptTermsOfService: checked, acceptPrivacyPolicy: checked }
  return {
    ...form,
    ...consentUpdates,
    ...(checked ? {} : emptyRegistrationFields),
  }
}

// Mirrors the registration and password-reset API policy.
export const newPasswordHint =
  'Use 8–32 characters with a letter, a number and a special character.'

export function getNewPasswordRules(password) {
  const length = getPasswordCharacterCount(password)
  return {
    length: length >= 8 && length <= 32,
    letter: /\p{L}/u.test(password),
    number: /\p{Nd}/u.test(password),
    special: /[\p{P}\p{S}]/u.test(password),
  }
}

export function getNewPasswordError(password) {
  const met = getNewPasswordRules(password)
  if (!met.length) return 'Use a password between 8 and 32 characters.'
  const missing = [
    ...(met.letter ? [] : ['a letter']),
    ...(met.number ? [] : ['a number']),
    ...(met.special ? [] : ['a special character, such as ! or ?']),
  ]
  if (!missing.length) return ''
  return `Add ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing.at(-1)}` : missing[0]}.`
}

export function getRegistrationFieldErrors(form, { requireConsent = true } = {}) {
  const errors = {}
  if (!form.firstName.trim()) errors.firstName = 'Enter your first name.'
  if (form.email.trim().length > 254 || !emailPattern.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }

  const passwordError = getNewPasswordError(form.password)
  if (passwordError) errors.password = passwordError
  if (form.password !== form.confirmPassword) {
    errors.confirmPassword = 'Your passwords do not match.'
  }
  if (requireConsent) {
    if (!form.ageConfirmed) errors.ageConfirmed = 'Confirm that you are 18 or older.'
    if (!form.acceptTermsOfService)
      errors.acceptTermsOfService = 'Accept the Terms of Use to continue.'
    if (!form.acceptPrivacyPolicy)
      errors.acceptPrivacyPolicy = 'Acknowledge the Privacy Policy to continue.'
  }
  return errors
}

export function getLoginFieldErrors(email, password) {
  const errors = {}
  if (email.trim().length > 254 || !emailPattern.test(email.trim()))
    errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Enter your password.'
  else if (password.length > 1_024) errors.password = 'Your password is too long.'
  return errors
}

export function getPasswordCharacterCount(password) {
  return Array.from(password).length
}
