import { describe, expect, it, vi } from 'vitest'
import {
  beginOAuthPopupCompletionBridge,
  readOAuthPopupResult,
} from './oauthPopupCompletion'

describe('OAuth popup completion bridge payload', () => {
  it('accepts a correlated safe result without credentials', () => {
    expect(readOAuthPopupResult(
      '?flowId=123e4567-e89b-42d3-a456-426614174000&provider=gmail&intent=connect&status=success',
    )).toEqual({
      type: 'parentsos:oauth-callback',
      flowId: '123e4567-e89b-42d3-a456-426614174000',
      provider: 'gmail',
      intent: 'connect',
      status: 'success',
    })
  })

  it('rejects invalid IDs, providers, intents, statuses, and token-like error fields', () => {
    const flowId = '123e4567-e89b-42d3-a456-426614174000'
    expect(readOAuthPopupResult(
      '?flowId=bad&provider=gmail&intent=connect&status=success',
    )).toBeNull()
    expect(readOAuthPopupResult(
      `?flowId=${flowId}&provider=microsoft&intent=connect&status=success`,
    )).toBeNull()
    expect(readOAuthPopupResult(
      `?flowId=${flowId}&provider=calendar&intent=unknown&status=success`,
    )).toBeNull()
    expect(readOAuthPopupResult(
      `?flowId=${flowId}&provider=calendar&intent=write&status=failure&code=access_token_secret`,
    )).toBeNull()
  })

  it('uses BroadcastChannel and exact-origin opener messaging, and cleans up on unmount', () => {
    const channel = {
      postMessage: vi.fn(),
      close: vi.fn(),
    }
    const BroadcastChannel = vi.fn(function MockBroadcastChannel() {
      return channel
    })
    const opener = { closed: false, postMessage: vi.fn() }
    const browser = {
      BroadcastChannel,
      opener,
      location: { origin: 'https://app.parentsos.test' },
      closed: false,
      close: vi.fn(),
      setTimeout: vi.fn(() => 1),
      clearTimeout: vi.fn(),
    }
    const result = {
      type: 'parentsos:oauth-callback',
      flowId: '123e4567-e89b-42d3-a456-426614174000',
      provider: 'gmail',
      intent: 'connect',
      status: 'success',
    }

    const cleanup = beginOAuthPopupCompletionBridge(result, { browser })

    expect(channel.postMessage).toHaveBeenCalledWith(result)
    expect(opener.postMessage).toHaveBeenCalledWith(result, 'https://app.parentsos.test')
    cleanup()
    expect(channel.close).toHaveBeenCalledOnce()
    expect(browser.clearTimeout).toHaveBeenCalledOnce()
  })

  it('attempts to close when the opener is unavailable and reports a blocked close', () => {
    const channel = { postMessage: vi.fn(), close: vi.fn() }
    const BroadcastChannel = vi.fn(function MockBroadcastChannel() {
      return channel
    })
    const setTimeout = vi.fn()
      .mockReturnValueOnce(1)
      .mockReturnValueOnce(2)
    const browser = {
      BroadcastChannel,
      opener: null,
      location: { origin: 'https://app.parentsos.test' },
      closed: false,
      close: vi.fn(),
      setTimeout,
      clearTimeout: vi.fn(),
    }
    const onCloseBlocked = vi.fn()

    beginOAuthPopupCompletionBridge({
      type: 'parentsos:oauth-callback',
      flowId: '123e4567-e89b-42d3-a456-426614174000',
      provider: 'calendar',
      intent: 'write',
      status: 'success',
    }, { browser, onCloseBlocked })

    setTimeout.mock.calls[0][0]()
    expect(browser.close).toHaveBeenCalledOnce()
    setTimeout.mock.calls[1][0]()
    expect(onCloseBlocked).toHaveBeenCalledOnce()
  })
})
