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
    crypto: {
      randomUUID: () => '123e4567-e89b-42d3-a456-426614174000',
    },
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
})

describe('central OAuth popup communication', () => {
  it('uses a unique named popup and accepts only its exact-origin correlated completion', async () => {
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

    browser.dispatchMessage({
      origin: 'https://attacker.example',
      source: popup,
      data: {
        type: OAUTH_CALLBACK_MESSAGE_TYPE,
        flowId: flow.flowId,
        provider: 'gmail',
        intent: 'connect',
        status: 'success',
      },
    })
    browser.dispatchMessage({
      origin: 'https://api.parentsos.test',
      source: {},
      data: {
        type: OAUTH_CALLBACK_MESSAGE_TYPE,
        flowId: flow.flowId,
        provider: 'gmail',
        intent: 'connect',
        status: 'success',
      },
    })
    expect(browser.removeEventListener).not.toHaveBeenCalled()

    browser.dispatchMessage({
      origin: 'https://api.parentsos.test',
      source: popup,
      data: {
        type: OAUTH_CALLBACK_MESSAGE_TYPE,
        flowId: flow.flowId,
        provider: 'gmail',
        intent: 'connect',
        status: 'success',
      },
    })

    await expect(flow.result).resolves.toMatchObject({
      status: 'success',
      provider: 'gmail',
      intent: 'connect',
    })
    expect(popup.close).toHaveBeenCalledOnce()
    expect(browser.removeEventListener).toHaveBeenCalledOnce()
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
    expect(browser.open).toHaveBeenCalledOnce()
  })

  it('keeps waiting while the popup is open and delays closed detection for callback delivery', async () => {
    const { browser, popup } = createBrowser()
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'gmail',
      closeGraceMs: 1_000,
    })
    let settled = false
    flow.result.then(() => { settled = true })
    browser.pollPopup()
    await Promise.resolve()
    expect(settled).toBe(false)

    popup.closed = true
    browser.pollPopup()
    expect(settled).toBe(false)
    popup.closed = false
    flow.cancel()
    await expect(flow.result).resolves.toMatchObject({ status: 'cancelled' })
    expect(browser.removeEventListener).toHaveBeenCalledOnce()
    expect(browser.clearInterval).toHaveBeenCalledOnce()
    expect(browser.clearTimeout).toHaveBeenCalledOnce()
    expect(popup.close).toHaveBeenCalledOnce()
  })

  it('confirms a saved connection when the completion message is delayed', async () => {
    const { browser, popup } = createBrowser()
    let checks = 0
    const flow = launchOAuthPopup({
      url: 'https://api.parentsos.test/authorize',
      provider: 'gmail',
      closeGraceMs: 0,
      verifyIntervalMs: 0,
      closedCompletionWaitMs: 10_000,
      verifyCompletion: async () => {
        checks += 1
        return true
      },
    })
    popup.closed = true

    browser.pollPopup()
    await Promise.resolve()
    await Promise.resolve()
    expect(checks).toBe(1)
    await expect(flow.result).resolves.toMatchObject({
      status: 'success',
      verifiedByStatus: true,
    })
  })

  it('surfaces provider failure and handles blocked, duplicate, manually closed, and timed-out popups', async () => {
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
    const timeoutHandler = timeoutBrowser.browser.setTimeout.mock.calls.at(-1)[0]
    timeoutHandler()
    await expect(timeoutFlow.result).resolves.toMatchObject({ status: 'timeout' })
    expect(timeoutPopup.close).toHaveBeenCalledOnce()
  })

  it('parses only supported same-tab callback failures', () => {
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
  })
})
