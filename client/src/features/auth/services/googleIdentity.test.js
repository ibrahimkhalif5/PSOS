import { describe, expect, it, vi } from 'vitest'
import {
  createGoogleIdentityManager,
  GOOGLE_IDENTITY_SCRIPT_URL,
} from './googleIdentity'

const validClientId = '123456789-test_client.apps.googleusercontent.com'

function createHarness(onAppend = () => {}) {
  const scripts = []
  const windowRef = {}
  const head = {
    appendChild(script) {
      scripts.push(script)
      script.parentNode = head
      onAppend(script, scripts.length, windowRef)
    },
    removeChild(script) {
      script.parentNode = null
    },
  }
  const documentRef = {
    head,
    createElement(tagName) {
      expect(tagName).toBe('script')
      const listeners = new Map()
      return {
        dataset: {},
        listeners,
        addEventListener(name, callback) {
          const callbacks = listeners.get(name) ?? new Set()
          callbacks.add(callback)
          listeners.set(name, callbacks)
        },
        removeEventListener(name, callback) {
          listeners.get(name)?.delete(callback)
        },
        dispatch(name) {
          for (const callback of [...(listeners.get(name) ?? [])]) callback()
        },
      }
    },
    querySelector(selector) {
      expect(selector).toBe('script[data-google-identity]')
      return scripts.find((script) => script.parentNode) ?? null
    },
  }
  return { documentRef, scripts, windowRef }
}

function exposeGoogle(windowRef, overrides = {}) {
  const identityApi = {
    initialize: vi.fn(),
    renderButton: vi.fn(),
    ...overrides,
  }
  windowRef.google = { accounts: { id: identityApi } }
  return identityApi
}

describe('shared Google Identity Services loader', () => {
  it('loads the official script and initializes once for concurrent callers', async () => {
    const harness = createHarness((script, _count, windowRef) => {
      queueMicrotask(() => {
        exposeGoogle(windowRef)
        script.dispatch('load')
      })
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
    })

    const firstLoad = manager.loadScript()
    const concurrentLoad = manager.loadScript()
    expect(concurrentLoad).toBe(firstLoad)
    await Promise.all([firstLoad, concurrentLoad])
    await Promise.all([
      manager.initialize(validClientId),
      manager.initialize(validClientId),
      manager.initialize(validClientId),
    ])

    expect(harness.scripts).toHaveLength(1)
    expect(harness.scripts[0].src).toBe(GOOGLE_IDENTITY_SCRIPT_URL)
    expect(harness.windowRef.google.accounts.id.initialize).toHaveBeenCalledTimes(1)
  })

  it('rejects a missing or invalid Client ID before requesting the script', async () => {
    const harness = createHarness()
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
    })

    await expect(manager.initialize('')).rejects.toMatchObject({ code: 'missing-client-id' })
    await expect(manager.initialize('not-a-client-id')).rejects.toMatchObject({ code: 'invalid-client-id' })
    expect(harness.scripts).toHaveLength(0)
  })

  it('times out a hung script request and removes its failed tag', async () => {
    const harness = createHarness()
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
      timeoutMs: 5,
      maxRetries: 0,
    })

    await expect(manager.loadScript()).rejects.toMatchObject({ code: 'script-timeout', retryable: true })
    expect(harness.scripts).toHaveLength(1)
    expect(harness.scripts[0].parentNode).toBeNull()
  })

  it('retries a network failure and succeeds when the next request loads', async () => {
    const harness = createHarness((script, count, windowRef) => {
      if (count === 1) {
        script.dispatch('error')
        return
      }
      exposeGoogle(windowRef)
      script.dispatch('load')
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
      maxRetries: 1,
      retryDelayMs: 0,
      wait: async () => {},
    })

    const loadedApi = await manager.loadScript()
    expect(loadedApi).toBe(harness.windowRef.google.accounts.id)
    expect(harness.scripts).toHaveLength(2)
    expect(harness.scripts[0].parentNode).toBeNull()
    expect(harness.scripts[1].parentNode).not.toBeNull()
  })

  it('supports a user retry after automatic retries are exhausted', async () => {
    let recover = false
    const harness = createHarness((script, _count, windowRef) => {
      if (!recover) {
        script.dispatch('error')
        return
      }
      exposeGoogle(windowRef)
      script.dispatch('load')
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
      maxRetries: 0,
    })

    await expect(manager.loadScript()).rejects.toMatchObject({ code: 'script-network' })
    recover = true
    await expect(manager.loadScript()).resolves.toBe(harness.windowRef.google.accounts.id)
    expect(harness.scripts).toHaveLength(2)
    expect(harness.scripts.filter((script) => script.parentNode)).toHaveLength(1)
  })

  it('retries a Google initialization exception without initializing twice after success', async () => {
    const initialize = vi.fn()
      .mockImplementationOnce(() => { throw new Error('test initialization failure') })
      .mockImplementation(() => undefined)
    const harness = createHarness((script, _count, windowRef) => {
      exposeGoogle(windowRef, { initialize })
      script.dispatch('load')
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
    })

    await expect(manager.initialize(validClientId)).rejects.toMatchObject({ code: 'initialization-failed' })
    await manager.initialize(validClientId)
    await manager.initialize(validClientId)

    expect(initialize).toHaveBeenCalledTimes(2)
    expect(harness.scripts).toHaveLength(1)
  })

  it('routes credentials to the currently mounted component after remounts', async () => {
    let initializeOptions
    const harness = createHarness((script, _count, windowRef) => {
      exposeGoogle(windowRef, {
        initialize: vi.fn((options) => { initializeOptions = options }),
      })
      script.dispatch('load')
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
    })
    const firstHandler = vi.fn()
    const releaseFirst = manager.registerCredentialHandler(firstHandler)
    await manager.initialize(validClientId)
    releaseFirst()

    const currentHandler = vi.fn()
    const releaseCurrent = manager.registerCredentialHandler(currentHandler)
    await manager.initialize(validClientId)
    initializeOptions.callback({ credential: 'non-secret-test-credential' })

    expect(harness.windowRef.google.accounts.id.initialize).toHaveBeenCalledTimes(1)
    expect(firstHandler).not.toHaveBeenCalled()
    expect(currentHandler).toHaveBeenCalledOnce()
    releaseCurrent()
    initializeOptions.callback({ credential: 'ignored-after-unmount' })
    expect(currentHandler).toHaveBeenCalledOnce()
  })

  it('keeps script loading independent from the consent/auth callback', async () => {
    const harness = createHarness((script, _count, windowRef) => {
      exposeGoogle(windowRef)
      script.dispatch('load')
    })
    const manager = createGoogleIdentityManager({
      getWindow: () => harness.windowRef,
      getDocument: () => harness.documentRef,
    })
    const credentialHandler = vi.fn()
    const unregister = manager.registerCredentialHandler(credentialHandler)

    await manager.initialize(validClientId)
    expect(harness.windowRef.google.accounts.id.initialize).toHaveBeenCalledOnce()
    expect(credentialHandler).not.toHaveBeenCalled()
    unregister()
    expect(credentialHandler).not.toHaveBeenCalled()
  })
})
