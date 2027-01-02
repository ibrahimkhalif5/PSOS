import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  apiUrl: vi.fn((path) => path),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiRequest } from '../../../services/apiClient'
import { disableGmailMonitoring, disconnectGmail, enableGmailMonitoring, getGmailMonitoring, getGmailSyncStatus, runGmailSync } from './gmailService'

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

describe('Gmail monitoring service', () => {
  it('sends the exact approval the parent reviewed and nothing else', async () => {
    apiRequest.mockResolvedValue({ data: { monitoring: {}, sync: {} } })
    await getGmailMonitoring('c1')
    await enableGmailMonitoring('c1', { revision: 3, policyVersion: 'gmail-monitoring-v1', scope: {}, enabled: false })
    await disableGmailMonitoring('c1')
    await runGmailSync('c1')
    await getGmailSyncStatus('c1')
    const base = '/api/integrations/gmail/connections/c1'
    expect(apiRequest.mock.calls.map(([path]) => path)).toEqual([`${base}/monitoring`, `${base}/monitoring`, `${base}/monitoring`, `${base}/sync`, `${base}/sync-status`])
    expect(JSON.parse(apiRequest.mock.calls[1][1].body)).toEqual({ enabled: true, monitoringApproved: true, revision: 3, policyVersion: 'gmail-monitoring-v1' })
    expect(JSON.parse(apiRequest.mock.calls[2][1].body)).toEqual({ enabled: false })
    expect(apiRequest.mock.calls[3][1]).toEqual({ method: 'POST' })
  })
})
