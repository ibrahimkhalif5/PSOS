import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./parentAuthService', () => ({
  getAuthenticatedAccount: vi.fn(),
  signInWithGoogle: vi.fn(),
}))

import { getAuthenticatedAccount, signInWithGoogle } from './parentAuthService'
import {
  authenticateGoogleCredential,
  getGoogleAuthenticationErrorMessage,
} from './googleAuthenticationService'

afterEach(() => vi.resetAllMocks())

function apiError(code, status = 400) {
  return Object.assign(new Error('internal provider detail'), { code, status })
}

describe('shared Google authentication service', () => {
  it('uses the same endpoint without consent for an existing Google user from either page', async () => {
    signInWithGoogle.mockResolvedValue({
      user: { id: 'existing-user' },
      isNewUser: false,
    })
    getAuthenticatedAccount.mockResolvedValue({ id: 'existing-user' })

    const loginResult = await authenticateGoogleCredential({
      credential: 'login-id-token',
    })
    const registrationResult = await authenticateGoogleCredential({
      credential: 'registration-id-token',
    })

    expect(loginResult).toEqual({
      status: 'authenticated',
      user: { id: 'existing-user' },
      isNewUser: false,
    })
    expect(registrationResult).toEqual(loginResult)
    expect(signInWithGoogle).toHaveBeenNthCalledWith(1, {
      credential: 'login-id-token',
    })
    expect(signInWithGoogle).toHaveBeenNthCalledWith(2, {
      credential: 'registration-id-token',
    })
  })

  it('requests new-user consent and submits it only after acceptance', async () => {
    signInWithGoogle
      .mockRejectedValueOnce(apiError('GOOGLE_REGISTRATION_CONSENT_REQUIRED'))
      .mockResolvedValueOnce({
        user: { id: 'new-user' },
        isNewUser: true,
      })
    getAuthenticatedAccount.mockResolvedValue({ id: 'new-user' })

    await expect(authenticateGoogleCredential({
      credential: 'new-user-id-token',
    })).resolves.toEqual({ status: 'consent-required' })
    await expect(authenticateGoogleCredential({
      credential: 'new-user-id-token',
      consentAccepted: true,
    })).resolves.toEqual({
      status: 'authenticated',
      user: { id: 'new-user' },
      isNewUser: true,
    })
    expect(signInWithGoogle).toHaveBeenNthCalledWith(1, {
      credential: 'new-user-id-token',
    })
    expect(signInWithGoogle).toHaveBeenNthCalledWith(2, {
      credential: 'new-user-id-token',
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    })
  })

  it('does not submit an empty credential', async () => {
    await expect(authenticateGoogleCredential({ credential: '' }))
      .resolves.toEqual({ status: 'cancelled' })
    expect(signInWithGoogle).not.toHaveBeenCalled()
  })

  it('handles invalid and expired credentials and accepts a fresh retry', async () => {
    signInWithGoogle
      .mockRejectedValueOnce(apiError('GOOGLE_CREDENTIAL_INVALID', 401))
      .mockResolvedValueOnce({
        user: { id: 'user-after-retry' },
        isNewUser: true,
      })
    getAuthenticatedAccount.mockResolvedValue({ id: 'user-after-retry' })

    await expect(authenticateGoogleCredential({
      credential: 'expired-token',
    })).resolves.toEqual({ status: 'invalid-credential' })
    await expect(authenticateGoogleCredential({
      credential: 'fresh-token',
    })).resolves.toMatchObject({
      status: 'authenticated',
      user: { id: 'user-after-retry' },
    })
    expect(signInWithGoogle).toHaveBeenNthCalledWith(1, {
      credential: 'expired-token',
    })
    expect(signInWithGoogle).toHaveBeenNthCalledWith(2, {
      credential: 'fresh-token',
    })
    expect(getGoogleAuthenticationErrorMessage('invalid-credential'))
      .toContain('fresh credential')
  })

  it.each([
    ['GOOGLE_ACCOUNT_CONFLICT', 'account-conflict'],
    ['GOOGLE_SIGN_IN_UNAVAILABLE', 'unavailable'],
    ['GOOGLE_SIGN_IN_CONFIGURATION', 'configuration-error'],
    ['GOOGLE_PROFILE_INCOMPLETE', 'profile-incomplete'],
  ])('normalizes %s without exposing backend details', async (code, status) => {
    signInWithGoogle.mockRejectedValue(apiError(code, 503))

    const result = await authenticateGoogleCredential({
      credential: 'synthetic-token',
    })

    expect(result).toEqual({ status })
    expect(JSON.stringify(result)).not.toContain('internal provider detail')
    expect(getGoogleAuthenticationErrorMessage(status)).not.toContain('internal')
  })

  it('distinguishes network errors from invalid Google credentials', async () => {
    signInWithGoogle.mockRejectedValue(new Error('network detail'))

    await expect(authenticateGoogleCredential({
      credential: 'synthetic-token',
    })).resolves.toEqual({ status: 'network-error' })
    expect(getGoogleAuthenticationErrorMessage('network-error'))
      .toContain('Check your connection')
  })

  it('does not report success until the created or authenticated session is confirmed', async () => {
    signInWithGoogle.mockResolvedValue({
      user: { id: 'google-user' },
      isNewUser: true,
    })
    getAuthenticatedAccount.mockResolvedValue({ id: 'different-user' })

    await expect(authenticateGoogleCredential({
      credential: 'valid-id-token',
      consentAccepted: true,
    })).resolves.toEqual({ status: 'session-failed' })
    expect(getGoogleAuthenticationErrorMessage('session-failed'))
      .toContain('could not confirm your signed-in session')
  })
})
