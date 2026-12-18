import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  apiUrl: vi.fn((path) => path),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiRequest } from '../../../services/apiClient'
import { disconnectGmail } from './gmailService'

afterEach(() => vi.clearAllMocks())

describe('Gmail disconnect service', () => {
  it('uses the existing authenticated Gmail connection DELETE endpoint', async () => {
    apiRequest.mockResolvedValue(undefined)
    await expect(disconnectGmail('gmail-connection/1')).resolves.toBeUndefined()
    expect(apiRequest).toHaveBeenCalledWith(
      '/api/integrations/gmail/connections/gmail-connection%2F1',
      { method: 'DELETE' },
    )
  })

  it('propagates backend disconnect failures to the dashboard confirmation flow', async () => {
    const requestError = Object.assign(new Error('Gmail disconnect failed'), { status: 500 })
    apiRequest.mockRejectedValue(requestError)
    await expect(disconnectGmail('gmail-connection')).rejects.toBe(requestError)
  })
})
