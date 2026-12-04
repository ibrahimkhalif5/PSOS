import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiRequest } from '../../../services/apiClient'
import { acceptHouseholdInvitation } from '../services/invitationService'
import { getInvitationReturnLocation, getInvitationTokenFromHash } from '../services/invitationContext'

afterEach(() => vi.clearAllMocks())

describe('invitation acceptance frontend integration', () => {
  it('reads the token from the URL fragment and does not treat query parameters as tokens', () => {
    expect(getInvitationTokenFromHash('#token=abc_123')).toBe('abc_123')
    expect(getInvitationTokenFromHash('?token=not-a-fragment')).toBe('')
  })

  it('preserves the acceptance path and fragment in in-memory route state', () => {
    expect(getInvitationReturnLocation({ pathname: '/accept-invitation', search: '', hash: '#token=private-token' }))
      .toEqual({ pathname: '/accept-invitation', search: '', hash: '#token=private-token' })
  })

  it('uses the existing service and posts the token in JSON to the acceptance API', async () => {
    apiRequest.mockResolvedValue({ data: { accepted: true } })

    await expect(acceptHouseholdInvitation('invitation-token')).resolves.toEqual({ accepted: true })
    expect(apiRequest).toHaveBeenCalledWith('/api/household-invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ token: 'invitation-token' }),
    })
  })
})
