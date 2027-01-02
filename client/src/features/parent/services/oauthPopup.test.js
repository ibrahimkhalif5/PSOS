import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  launchOAuthPopup,
  OAUTH_CALLBACK_MESSAGE_TYPE,
  parseOAuthReturn,
} from './oauthPopup'

function createBrowser(popup = { closed: false, close: vi.fn() }) {
  const listeners = new Map()
  const channels = new Map()
  let intervalHandler

  class MockBroadcastChannel {
    constructor(name) {
      this.name = name
      this.addEventListener = vi.fn((eventName, listener) => {
        if (eventName === 'message') this.listener = listener
      })
      this.removeEventListener = vi.fn()
      this.postMessage = vi.fn()
      this.close = vi.fn()
      channels.set(name, this)
    }

    emit(data) {
      this.listener?.({ data })
    }
  }

  const browser = {
    crypto: { randomUUID: () => '123e4567-e89b-42d3-a456-426614174000' },
    location: { origin: 'https://app.parentsos.test' },
    open: vi.fn(() => popup),
    addEventListener: vi.fn((name, listener) => listeners.set(name, listener)),
    removeEventListener: vi.fn((name, listener) => {
      if (listeners.get(name) === listener) listeners.delete(name)
    }),
    setInterval: vi.fn((handler) => {
      intervalHandler = handler
      return 1
    }),
    clearInterval: vi.fn(),
    setTimeout: vi.fn(() => 2),
    clearTimeout: vi.fn(),
    dispatchMessage(event) {
      listeners.get('message')?.(event)
    },
    pollPopup() {
      intervalHandler?.()
    },
    channels,
  }

  vi.stubGlobal('window', browser)
  vi.stubGlobal('crypto', browser.crypto)
  vi.stubGlobal('BroadcastChannel', MockBroadcastChannel)
  return { browser, popup }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('central OAuth popup communication', () => {
  it('correlates a unique Gmail flow and accepts only trusted origin/source messages', async () => {
    const { browser, popup } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/gmail/authorize',
      provider: 'gmail',
    })
    const openedUrl = new URL(browser.open.mock.calls[0][0])

    expect(flow.opened).toBe(true)
    expect(openedUrl.searchParams.get('popupId')).toBe(flow.flowId)
    expect(browser.open.mock.calls[0][1]).toBe(`parentsos-oauth-${flow.flowId}`)
    expect(browser.open.mock.calls[0][2]).toContain('popup=yes')

    const completion = {
      type: OAUTH_CALLBACK_MESSAGE_TYPE,
      flowId: flow.flowId,
      provider: 'gmail',
      intent: 'connect',
      status: 'success',
    }
    browser.dispatchMessage({
      origin: 'https://attacker.example',
      source: popup,
      data: completion,
    })
    browser.dispatchMessage({
      origin: 'https://api.parentsos.test',
      source: {},
      data: completion,
    })
    expect(browser.removeEventListener).not.toHaveBeenCalled()

    browser.dispatchMessage({
      origin: 'https://api.parentsos.test',
      source: popup,
      data: completion,
    })
    browser.channels.get(`parentsos-oauth-${flow.flowId}`).emit(completion)
    await expect(flow.result).resolves.toMatchObject({
      status: 'success',
      provider: 'gmail',
      intent: 'connect',
    })
    expect(popup.close).toHaveBeenCalledOnce()
    expect(browser.removeEventListener).toHaveBeenCalledOnce()
    expect(browser.channels.get(`parentsos-oauth-${flow.flowId}`).close)
      .toHaveBeenCalledOnce()
  })

  it('accepts bridge completion through BroadcastChannel when the opener is unavailable', async () => {
    const { browser, popup } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/calendar/authorize',
      provider: 'calendar',
    })
    const channel = browser.channels.get(`parentsos-oauth-${flow.flowId}`)

    channel.emit({
      type: OAUTH_CALLBACK_MESSAGE_TYPE,
      flowId: flow.flowId,
      provider: 'calendar',
      intent: 'connect',
      status: 'success',
    })

    await expect(flow.result).resolves.toMatchObject({
      status: 'success',
      provider: 'calendar',
    })
    expect(channel.close).toHaveBeenCalledOnce()
    expect(popup.close).toHaveBeenCalledOnce()
  })

  it('accepts a same-origin popup bridge postMessage with the same flow ID', async () => {
    const { browser, popup } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/calendar/authorize',
      provider: 'calendar',
    })

    browser.dispatchMessage({
      origin: 'https://app.parentsos.test',
      source: popup,
      data: {
        type: OAUTH_CALLBACK_MESSAGE_TYPE,
        flowId: flow.flowId,
        provider: 'calendar',
        intent: 'connect',
        status: 'success',
      },
    })
    await expect(flow.result).resolves.toMatchObject({ status: 'success' })
  })

  it('waits through the close grace period and verifies backend status before reporting cancellation', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(0))
    const { browser, popup } = createBrowser()
    let checks = 0
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/gmail/authorize',
      provider: 'gmail',
      closeGraceMs: 1_000,
      closedCompletionWaitMs: 8_000,
      verifyIntervalMs: 1_000,
      verifyCompletion: () => {
        checks += 1
        return checks === 2
      },
    })
    popup.closed = true

    browser.pollPopup()
    vi.setSystemTime(new Date(999))
    browser.pollPopup()
    expect(checks).toBe(0)

    vi.setSystemTime(new Date(1_000))
    browser.pollPopup()
    await Promise.resolve()
    await Promise.resolve()
    expect(checks).toBe(1)

    vi.setSystemTime(new Date(2_000))
    browser.pollPopup()
    await Promise.resolve()
    await Promise.resolve()
    expect(checks).toBe(2)
    await expect(flow.result).resolves.toMatchObject({
      status: 'success',
      verifiedByStatus: true,
    })
    expect(checks).toBe(2)
  })

  it('does not report cancellation while the popup is still open', async () => {
    const { browser } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'gmail',
    })
    browser.pollPopup()
    await Promise.resolve()
    expect(flow.result).toBeInstanceOf(Promise)
    expect(browser.removeEventListener).not.toHaveBeenCalled()
    flow.cancel()
    await expect(flow.result).resolves.toMatchObject({ status: 'cancelled' })
    expect(browser.removeEventListener).toHaveBeenCalledOnce()
    expect(browser.clearInterval).toHaveBeenCalledOnce()
    expect(browser.clearTimeout).toHaveBeenCalledOnce()
  })

  it('reports a closed window once, straight away, and can bring it to the front', async () => {
    vi.useFakeTimers()
    const popup = { closed: false, close: vi.fn(), focus: vi.fn() }
    const { browser } = createBrowser(popup)
    const onWindowClosed = vi.fn()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/gmail/authorize',
      provider: 'gmail',
      verifyCompletion: vi.fn().mockResolvedValue(false),
      onWindowClosed,
    })
    flow.focus()
    expect(popup.focus).toHaveBeenCalledOnce()
    browser.pollPopup()
    expect(onWindowClosed).not.toHaveBeenCalled()
    popup.closed = true
    browser.pollPopup()
    browser.pollPopup()
    expect(onWindowClosed).toHaveBeenCalledOnce()
    flow.focus()
    expect(popup.focus).toHaveBeenCalledOnce()
    flow.cancel()
    await expect(flow.result).resolves.toMatchObject({ status: 'cancelled' })
  })

  it('surfaces provider failure and handles busy, blocked, manually closed, and timed-out popups', async () => {
    const { browser, popup } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/calendar/authorize',
      provider: 'calendar',
    })
    expect(launchOAuthPopup({
      url: 'https://api.parentsos.test/api/integrations/gmail/authorize',
      provider: 'gmail',
    })).toEqual({ opened: false, reason: 'busy' })

    browser.dispatchMessage({
      origin: 'https://api.parentsos.test',
      source: popup,
      data: {
        type: OAUTH_CALLBACK_MESSAGE_TYPE,
        flowId: flow.flowId,
        provider: 'calendar',
        intent: 'connect',
        status: 'failure',
        code: 'CALENDAR_AUTHORIZATION_CANCELLED',
        access_token: 'must-not-be-forwarded',
      },
    })
    await expect(flow.result).resolves.toMatchObject({
      status: 'failure',
      code: 'CALENDAR_AUTHORIZATION_CANCELLED',
    })

    createBrowser(null)
    expect(launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'gmail',
    })).toEqual({ opened: false, reason: 'blocked' })
    vi.unstubAllGlobals()

    const closed = { closed: false, close: vi.fn() }
    const closedBrowser = createBrowser(closed)
    const closedFlow = launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'calendar',
      intent: 'write',
      closeGraceMs: 0,
    })
    closed.closed = true
    closedBrowser.browser.pollPopup()
    await expect(closedFlow.result).resolves.toMatchObject({ status: 'closed' })

    const timeoutPopup = { closed: false, close: vi.fn() }
    const timeoutBrowser = createBrowser(timeoutPopup)
    const timeoutFlow = launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'gmail',
    })
    timeoutBrowser.browser.setTimeout.mock.calls.at(-1)[0]()
    await expect(timeoutFlow.result).resolves.toMatchObject({ status: 'timeout' })
    expect(timeoutPopup.close).toHaveBeenCalledOnce()
  })

  it('allows only known failure returns and does not accept a forgeable success query', () => {
    expect(parseOAuthReturn(
      '?oauthProvider=calendar&oauthStatus=failure&oauthIntent=write&oauthCode=CALENDAR_WRITE_SCOPE_MISSING',
    )).toEqual({
      provider: 'calendar',
      status: 'failure',
      intent: 'write',
      code: 'CALENDAR_WRITE_SCOPE_MISSING',
    })
    expect(parseOAuthReturn('?oauthProvider=microsoft&oauthStatus=failure&oauthIntent=connect')).toBeNull()
    expect(parseOAuthReturn('?oauthProvider=gmail&oauthStatus=success&oauthIntent=connect')).toBeNull()
    expect(parseOAuthReturn('?oauthProvider=gmail&oauthStatus=failure&oauthIntent=unknown')).toBeNull()
    expect(parseOAuthReturn('?oauthProvider=gmail&oauthStatus=failure&oauthIntent=connect&oauthCode=access_token_secret')).toBeNull()
  })
})
