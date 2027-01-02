import { beforeEach, describe, expect, it, vi } from 'vitest'
import { enableGmailMonitoring, getGmailMonitoring } from './gmailService'
import { keepCheckingOn } from './keepChecking'

vi.mock('./gmailService', () => ({
  enableGmailMonitoring: vi.fn(),
  getGmailMonitoring: vi.fn(),
}))

const saved = { senderEmails: ['school@example.test'], labelIds: [] }
const off = { enabled: false, revision: 4, policyVersion: '1', scope: saved }

describe('keepCheckingOn', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    getGmailMonitoring.mockResolvedValue(off)
    enableGmailMonitoring.mockResolvedValue({ ...off, enabled: true })
  })

  it('keeps checking on after a parent who agreed adds someone', async () => {
    expect((await keepCheckingOn('g1', saved, true)).enabled).toBe(true)
    expect(enableGmailMonitoring).toHaveBeenCalledWith('g1', off)
  })

  it('never turns checking on when it was off before', async () => {
    expect((await keepCheckingOn('g1', saved, false)).enabled).toBe(false)
    expect(enableGmailMonitoring).not.toHaveBeenCalled()
  })

  it('does nothing when the saved choices are not the ones the parent saw', async () => {
    const scope = { senderEmails: ['other@example.test'], labelIds: [] }
    getGmailMonitoring.mockResolvedValue({ ...off, scope })
    await keepCheckingOn('g1', saved, true)
    expect(enableGmailMonitoring).not.toHaveBeenCalled()
  })

  it('does nothing when every choice was removed', async () => {
    await keepCheckingOn('g1', { senderEmails: [], labelIds: [] }, true)
    expect(enableGmailMonitoring).not.toHaveBeenCalled()
  })

  it('shows checking as off when it could not be kept on', async () => {
    enableGmailMonitoring.mockRejectedValue(new Error('down'))
    const onFailed = vi.fn()
    const result = await keepCheckingOn('g1', saved, true, onFailed)
    expect(result.enabled).toBe(false)
    expect(onFailed).toHaveBeenCalledOnce()
  })
})
