import { validateGoogleClientId } from './googleClientId'

export const GOOGLE_IDENTITY_SCRIPT_URL = 'https://accounts.google.com/gsi/client'

export class GoogleIdentityError extends Error {
  constructor(code, message, retryable = true) {
    super(message)
    this.name = 'GoogleIdentityError'
    this.code = code
    this.retryable = retryable
  }
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds))
}

export function createGoogleIdentityManager({
  getWindow = () => (typeof window === 'undefined' ? undefined : window),
  getDocument = () => (typeof document === 'undefined' ? undefined : document),
  timeoutMs = 8_000,
  maxRetries = 2,
  retryDelayMs = 350,
  wait = delay,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
} = {}) {
  let scriptPromise
  let initializationPromise
  let initializedClientId
  let activeCredentialHandler

  function getIdentityApi() {
    return getWindow()?.google?.accounts?.id
  }

  function removeOwnedScript(script) {
    if (!script || script.dataset?.googleIdentity !== 'true') return
    script.dataset.googleIdentityState = 'failed'
    if (script.parentNode?.removeChild) {
      script.parentNode.removeChild(script)
    } else {
      script.remove?.()
    }
  }

  function loadSingleAttempt() {
    const identityApi = getIdentityApi()
    if (identityApi) return Promise.resolve(identityApi)

    const documentRef = getDocument()
    if (!documentRef?.head || typeof documentRef.createElement !== 'function') {
      return Promise.reject(new GoogleIdentityError(
        'document-unavailable',
        'Google Sign-In could not access the page to load Google services.',
        false
      ))
    }

    let script = documentRef.querySelector?.('script[data-google-identity]')
    if (script && script.dataset?.googleIdentityState !== 'loading') {
      // A stale or previously failed tag will never fire another load event.
      removeOwnedScript(script)
      script = null
    }

    const createdScript = !script
    if (!script) {
      script = documentRef.createElement('script')
      script.src = GOOGLE_IDENTITY_SCRIPT_URL
      script.async = true
      script.defer = true
      script.dataset.googleIdentity = 'true'
    }
    script.dataset.googleIdentityState = 'loading'

    return new Promise((resolve, reject) => {
      let settled = false
      let timeout

      const cleanup = () => {
        if (timeout !== undefined) clearTimer(timeout)
        script.removeEventListener?.('load', handleLoad)
        script.removeEventListener?.('error', handleError)
      }

      const fail = (error) => {
        if (settled) return
        settled = true
        cleanup()
        removeOwnedScript(script)
        reject(error)
      }

      const handleLoad = () => {
        const api = getIdentityApi()
        if (!api) {
          fail(new GoogleIdentityError(
            'script-api-missing',
            'Google services loaded without the Sign-In API. Retry the connection.',
            true
          ))
          return
        }
        if (settled) return
        settled = true
        script.dataset.googleIdentityState = 'loaded'
        cleanup()
        resolve(api)
      }

      const handleError = () => fail(new GoogleIdentityError(
        'script-network',
        'Google Sign-In could not connect to Google. Check your network, VPN, firewall, or browser extensions, then retry.',
        true
      ))

      script.addEventListener('load', handleLoad)
      script.addEventListener('error', handleError)
      timeout = setTimer(() => fail(new GoogleIdentityError(
        'script-timeout',
        'Google Sign-In timed out while connecting to Google. Check your network or browser extensions, then retry.',
        true
      )), timeoutMs)

      if (createdScript) documentRef.head.appendChild(script)
    })
  }

  async function loadWithRetries() {
    let lastError
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        return await loadSingleAttempt()
      } catch (error) {
        lastError = error instanceof GoogleIdentityError
          ? error
          : new GoogleIdentityError(
              'script-network',
              'Google Sign-In could not connect to Google. Check your network or browser extensions, then retry.',
              true
            )
        if (!lastError.retryable || attempt === maxRetries) throw lastError
        await wait(retryDelayMs * (2 ** attempt))
      }
    }
    throw lastError
  }

  function loadScript() {
    const identityApi = getIdentityApi()
    if (identityApi) return Promise.resolve(identityApi)
    if (scriptPromise) return scriptPromise

    scriptPromise = loadWithRetries().catch((error) => {
      // Clear the shared promise so a user-initiated retry starts a fresh request.
      scriptPromise = undefined
      throw error
    })
    return scriptPromise
  }

  async function initialize(clientId) {
    const validClientId = validateGoogleClientId(clientId)
    if (initializedClientId && initializedClientId !== validClientId) {
      throw new GoogleIdentityError(
        'client-id-conflict',
        'Google Sign-In was already initialized with a different Client ID. Check the frontend and backend configuration.',
        false
      )
    }

    const identityApi = await loadScript()
    if (initializedClientId === validClientId) return identityApi

    if (!initializationPromise) {
      initializationPromise = Promise.resolve().then(() => {
        identityApi.initialize({
          client_id: validClientId,
          auto_select: false,
          callback: (response) => activeCredentialHandler?.(response),
        })
        initializedClientId = validClientId
      }).catch(() => {
        initializedClientId = undefined
        initializationPromise = undefined
        throw new GoogleIdentityError(
          'initialization-failed',
          'Google Sign-In could not initialize. Retry; if it persists, check the OAuth Client ID and authorized JavaScript origins.',
          true
        )
      })
    }

    await initializationPromise
    if (initializedClientId !== validClientId) {
      throw new GoogleIdentityError(
        'client-id-conflict',
        'Google Sign-In was already initialized with a different Client ID. Check the frontend and backend configuration.',
        false
      )
    }
    return identityApi
  }

  function registerCredentialHandler(handler) {
    activeCredentialHandler = handler
    return () => {
      if (activeCredentialHandler === handler) activeCredentialHandler = undefined
    }
  }

  return { loadScript, initialize, registerCredentialHandler }
}

const googleIdentityManager = createGoogleIdentityManager()

export const loadGoogleIdentityScript = () => googleIdentityManager.loadScript()
export const initializeGoogleIdentity = (clientId) => googleIdentityManager.initialize(clientId)
export const registerGoogleCredentialHandler = (handler) =>
  googleIdentityManager.registerCredentialHandler(handler)
