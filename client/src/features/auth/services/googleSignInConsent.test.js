import { describe, expect, it } from 'vitest'
import {
  getGoogleSignInConsentDescription,
  isGoogleSignInConsentComplete,
} from './googleSignInConsent'

describe('Google sign-in consent', () => {
  it('requires both age and policy acknowledgement', () => {
    expect(isGoogleSignInConsentComplete({ ageConfirmed: true, policiesAccepted: true })).toBe(true)
    expect(isGoogleSignInConsentComplete({ ageConfirmed: true, policiesAccepted: false })).toBe(false)
    expect(isGoogleSignInConsentComplete({ ageConfirmed: false, policiesAccepted: true })).toBe(false)
  })

  it('keeps the existing concise sign-in and registration consent wording', () => {
    expect(getGoogleSignInConsentDescription())
      .toBe('Please confirm your age and agree to our terms to continue.')
    expect(getGoogleSignInConsentDescription('registration'))
      .toContain('before creating your account')
  })
})
