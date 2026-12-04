const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const emptyRegistrationFields = {
  firstName: '',
  lastName: '',
  email: '',
  password: '',
  confirmPassword: '',
}

export function areRegistrationConfirmationsComplete(form) {
  return Boolean(form.ageConfirmed && form.acceptTermsOfService && form.acceptPrivacyPolicy)
}

export function updateRegistrationConfirmation(form, confirmation, checked) {
  const consentUpdates = confirmation === 'ageConfirmed'
    ? { ageConfirmed: checked }
    : { acceptTermsOfService: checked, acceptPrivacyPolicy: checked }
  return {
    ...form,
    ...consentUpdates,
    ...(checked ? {} : emptyRegistrationFields),
  }
}

export function getRegistrationFieldErrors(form) {
  const errors = {}
  if (!form.firstName.trim()) errors.firstName = 'Enter your first name.'
  if (!form.lastName.trim()) errors.lastName = 'Enter your last name.'
  if (form.email.trim().length > 254 || !emailPattern.test(form.email.trim())) {
    errors.email = 'Enter a valid email address.'
  }

  const passwordLength = Array.from(form.password).length
  if (passwordLength < 8 || passwordLength > 32) {
    errors.password = 'Use a password between 8 and 32 characters.'
  }
  if (form.password !== form.confirmPassword) {
    errors.confirmPassword = 'Your passwords do not match.'
  }
  if (!form.ageConfirmed) errors.ageConfirmed = 'Confirm that you are 18 or older.'
  if (!form.acceptTermsOfService) errors.acceptTermsOfService = 'Accept the Terms of Service to continue.'
  if (!form.acceptPrivacyPolicy) errors.acceptPrivacyPolicy = 'Acknowledge the Privacy Policy to continue.'
  return errors
}

export function getLoginFieldErrors(email, password) {
  const errors = {}
  if (email.trim().length > 254 || !emailPattern.test(email.trim())) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Enter your password.'
  else if (password.length > 1_024) errors.password = 'Your password is too long.'
  return errors
}

export function getPasswordCharacterCount(password) {
  return Array.from(password).length
}
