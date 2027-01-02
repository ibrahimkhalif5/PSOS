import { describe, expect, it } from 'vitest'
import { areRegistrationConfirmationsComplete, getLoginFieldErrors, getNewPasswordError, getPasswordCharacterCount, getRegistrationFieldErrors, updateRegistrationConfirmation } from './authFormValidation'

const validRegistration = {
  firstName: 'Alex',
  lastName: 'Parent',
  email: 'alex@example.com',
  password: 'parent-pass1',
  confirmPassword: 'parent-pass1',
  ageConfirmed: true,
  acceptTermsOfService: true,
  acceptPrivacyPolicy: true,
}

describe('authentication form validation', () => {
  it('unlocks registration only after both confirmations and clears fields when either is unchecked', () => {
    const emptyForm = {
      ...validRegistration,
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
      ageConfirmed: false,
      acceptTermsOfService: false,
      acceptPrivacyPolicy: false,
    }
    const ageOnly = updateRegistrationConfirmation(emptyForm, 'ageConfirmed', true)
    const legalOnly = updateRegistrationConfirmation(emptyForm, 'legalConsent', true)
    expect(areRegistrationConfirmationsComplete(ageOnly)).toBe(false)
    expect(areRegistrationConfirmationsComplete(legalOnly)).toBe(false)

    const enteredForm = {
      ...validRegistration,
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    }
    expect(areRegistrationConfirmationsComplete(enteredForm)).toBe(true)

    const consentRemoved = updateRegistrationConfirmation(enteredForm, 'legalConsent', false)
    expect(consentRemoved).toMatchObject({
      acceptTermsOfService: false,
      acceptPrivacyPolicy: false,
      firstName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
    })
    expect(areRegistrationConfirmationsComplete(consentRemoved)).toBe(false)

    const ageRemoved = updateRegistrationConfirmation(enteredForm, 'ageConfirmed', false)
    expect(ageRemoved.ageConfirmed).toBe(false)
    expect(ageRemoved.acceptTermsOfService).toBe(true)
    expect(ageRemoved.acceptPrivacyPolicy).toBe(true)
    expect(ageRemoved.email).toBe('')
    expect(areRegistrationConfirmationsComplete(ageRemoved)).toBe(false)
  })

  it('accepts valid registration while requiring age and policy acknowledgements', () => {
    expect(getRegistrationFieldErrors(validRegistration)).toEqual({})
    expect(getRegistrationFieldErrors({ ...validRegistration, ageConfirmed: false })).toMatchObject({
      ageConfirmed: 'Confirm that you are 18 or older.',
    })
    expect(getRegistrationFieldErrors({ ...validRegistration, acceptTermsOfService: false })).toHaveProperty('acceptTermsOfService')
    expect(getRegistrationFieldErrors({ ...validRegistration, acceptPrivacyPolicy: false })).toHaveProperty('acceptPrivacyPolicy')
  })

  it('validates account details before collecting consent in the confirmation dialog', () => {
    const accountDetails = {
      firstName: validRegistration.firstName,
      lastName: validRegistration.lastName,
      email: validRegistration.email,
      password: validRegistration.password,
      confirmPassword: validRegistration.confirmPassword,
    }
    expect(getRegistrationFieldErrors(accountDetails, { requireConsent: false })).toEqual({})
    expect(getRegistrationFieldErrors(accountDetails)).toHaveProperty('ageConfirmed')
  })

  it('validates names, email, password length, and confirmation', () => {
    const errors = getRegistrationFieldErrors({
      ...validRegistration,
      firstName: ' ',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'different',
    })

    expect(errors).toMatchObject({
      firstName: 'Enter your first name.',
      email: 'Enter a valid email address.',
      password: 'Use a password between 8 and 32 characters.',
      confirmPassword: 'Your passwords do not match.',
    })
  })

  it.each([
    ['parent-pass1', ''],
    ['parent-pass', 'Add a number.'],
    ['parentpass1', 'Add a special character, such as ! or ?.'],
    ['parentpass', 'Add a number and a special character, such as ! or ?.'],
    ['12345678!', 'Add a letter.'],
    ['a1!', 'Use a password between 8 and 32 characters.'],
    ['éèàùçôî1$', ''],
  ])('applies the registration and reset password policy to %s', (password, message) => {
    expect(getNewPasswordError(password)).toBe(message)
  })

  it('counts password code points consistently with the registration API', () => {
    expect(getPasswordCharacterCount('password')).toBe(8)
    expect(getPasswordCharacterCount('😀😀😀😀😀😀😀😀')).toBe(8)
    expect(getPasswordCharacterCount('a'.repeat(33))).toBe(33)
  })

  it('requires a valid email and non-empty password for login', () => {
    expect(getLoginFieldErrors(' alex@example.com ', 'secret')).toEqual({})
    expect(getLoginFieldErrors('', '')).toEqual({
      email: 'Enter a valid email address.',
      password: 'Enter your password.',
    })
  })
})
