import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiRequest } from '../../../services/apiClient'
import { completePasswordReset, loginAccount, registerParent, requestAccountDeletion, requestPasswordReset, signInWithGoogle } from './parentAuthService'

afterEach(() => vi.clearAllMocks())

describe('parent authentication service contracts', () => {
  it('sends the existing registration fields without adding setup requirements', async () => {
    apiRequest.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    const input = {
      firstName: 'Alex',
      lastName: 'Parent',
      email: 'alex@example.com',
      password: 'parent-pass',
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    }

    await expect(registerParent(input)).resolves.toEqual({ id: 'user-1' })
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  })

  it('sends only email and password for login', async () => {
    apiRequest.mockResolvedValue({ data: { user: { id: 'user-1' } } })

    await expect(loginAccount({ email: 'alex@example.com', password: 'secret' }))
      .resolves.toEqual({ id: 'user-1' })
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alex@example.com', password: 'secret' }),
    })
  })

  it('submits the password-reset request to the backend without treating delivery as confirmed', async () => {
    const response = { message: 'If an account exists for that email, a password reset link will be sent shortly.' }
    apiRequest.mockResolvedValue(response)

    await expect(requestPasswordReset('parent@example.test')).resolves.toEqual(response)
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: 'parent@example.test' }),
    })
  })

  it('submits the one-time token and new password in the backend request format', async () => {
    apiRequest.mockResolvedValue({ message: 'Password has been reset successfully.' })

    await expect(completePasswordReset('A'.repeat(43), 'new-password-123'))
      .resolves.toEqual({ message: 'Password has been reset successfully.' })
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: 'A'.repeat(43), newPassword: 'new-password-123' }),
    })
  })

  it('propagates a failed reset request instead of reporting success', async () => {
    const requestError = Object.assign(new Error('Reset link is invalid.'), { status: 400, code: 'INVALID_PASSWORD_RESET_TOKEN' })
    apiRequest.mockRejectedValue(requestError)

    await expect(completePasswordReset('A'.repeat(43), 'new-password-123')).rejects.toBe(requestError)
  })

  it('submits explicit account deletion details to the authenticated deletion endpoint', async () => {
    const response = { data: { deletionCompleted: true, alreadyDeleted: false } }
    const input = {
      confirmDeletion: true,
      scope: 'account',
      reason: 'privacy_concerns',
      currentPassword: 'current-password',
    }
    apiRequest.mockResolvedValue(response)

    await expect(requestAccountDeletion(input)).resolves.toEqual(response)
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/account-deletion', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  })

  it('sends the Other explanation with the existing deletion request', async () => {
    const input = {
      confirmDeletion: true,
      scope: 'account',
      reason: 'other',
      reasonExplanation: 'The service did not meet my needs.',
      currentPassword: 'P@ssw0rd-Example',
    }
    apiRequest.mockResolvedValue({ data: { deletionCompleted: true } })

    await requestAccountDeletion(input)

    expect(apiRequest).toHaveBeenCalledWith('/api/auth/account-deletion', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  })

  it('sends Google ID credentials and explicit registration consent to the actual auth endpoint', async () => {
    apiRequest.mockResolvedValue({ data: { user: { id: 'google-user' }, isNewUser: true } })
    const input = {
      credential: 'google-id-token',
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    }

    await expect(signInWithGoogle(input)).resolves.toEqual({ user: { id: 'google-user' }, isNewUser: true })
    expect(apiRequest).toHaveBeenCalledWith('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify(input),
    })
  })
})
