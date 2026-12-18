import { describe, expect, it, vi } from 'vitest'
import {
  authenticateGoogleCredential,
  clearRememberedGoogleSignInConsent,
  hasRememberedGoogleSignInConsent,
  isGoogleSignInConsentComplete,
  rememberGoogleSignInConsent,
} from './googleSignInConsent'

function createStorage() {
  const entries = new Map()
  return {
    getItem: vi.fn((key) => entries.get(key) ?? null),
    setItem: vi.fn((key, value) => entries.set(key, value)),
    removeItem: vi.fn((key) => entries.delete(key)),
  }
}

describe('Google sign-in consent', () => {
  it('requires both age and policy acknowledgement', () => {
    expect(isGoogleSignInConsentComplete({ ageConfirmed: true, policiesAccepted: true })).toBe(true)
    expect(isGoogleSignInConsentComplete({ ageConfirmed: true, policiesAccepted: false })).toBe(false)
    expect(isGoogleSignInConsentComplete({ ageConfirmed: false, policiesAccepted: true })).toBe(false)
  })

  it('remembers or clears the browser convenience flag without making it an authorization source', () => {
    const storage = createStorage()
    expect(hasRememberedGoogleSignInConsent(storage)).toBe(false)
    rememberGoogleSignInConsent(storage)
    expect(hasRememberedGoogleSignInConsent(storage)).toBe(true)
    clearRememberedGoogleSignInConsent(storage)
    expect(hasRememberedGoogleSignInConsent(storage)).toBe(false)
  })

  it('sends explicit consent through the existing authentication service only after the dialog is accepted', async () => {
    const authenticate = vi.fn(async (input) => ({ user: { id: 'user-1' }, input }))
    const recordConsent = vi.fn()
    const result = await authenticateGoogleCredential({
      credential: 'google-id-token',
      consentAccepted: true,
      authenticate,
      onConsentRecorded: recordConsent,
    })

    expect(authenticate).toHaveBeenCalledWith({
      credential: 'google-id-token',
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    })
    expect(recordConsent).toHaveBeenCalledOnce()
    expect(result.status).toBe('authenticated')
  })

  it('does not remember consent if authentication fails or the provider returns no credential', async () => {
    const authenticate = vi.fn(async () => { throw new Error('authentication failed') })
    const recordConsent = vi.fn()
    await expect(authenticateGoogleCredential({
      credential: 'google-id-token',
      consentAccepted: true,
      authenticate,
      onConsentRecorded: recordConsent,
    })).rejects.toThrow('authentication failed')
    await expect(authenticateGoogleCredential({
      credential: '',
      consentAccepted: true,
      authenticate,
      onConsentRecorded: recordConsent,
    })).resolves.toEqual({ status: 'cancelled' })
    expect(recordConsent).not.toHaveBeenCalled()
    expect(authenticate).toHaveBeenCalledOnce()
  })

  it('fails closed when browser storage is unavailable', () => {
    const storage = {
      getItem: () => { throw new Error('storage blocked') },
      setItem: () => { throw new Error('storage blocked') },
      removeItem: () => { throw new Error('storage blocked') },
    }
    expect(hasRememberedGoogleSignInConsent(storage)).toBe(false)
    expect(() => rememberGoogleSignInConsent(storage)).not.toThrow()
    expect(() => clearRememberedGoogleSignInConsent(storage)).not.toThrow()
  })
})
