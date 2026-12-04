import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiRequest } from '../../../services/apiClient'
import { loginAccount, registerParent } from './parentAuthService'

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
})
