export const OAUTH_CALLBACK_MESSAGE_TYPE = 'parentsos:oauth-callback'

const popupFeatures = 'popup=yes,width=620,height=760,resizable=yes,scrollbars=yes'
const allowedProviders = new Set(['gmail', 'calendar'])
const allowedIntents = new Set(['connect', 'write'])
const allowedStatuses = new Set(['success', 'failure'])
const popupIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const safeCodePattern = /^[A-Z0-9_]{1,100}$/
let activePopup = null

function createFlowId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID()
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function closePopup(popup) {
  try {
    if (popup && !popup.closed) popup.close()
  } catch {
    // The provider may have navigated the popup to a cross-origin document.
  }
}

function isValidCompletion(data, flowId, provider, intent) {
  return Boolean(
    data &&
    typeof data === 'object' &&
    data.type === OAUTH_CALLBACK_MESSAGE_TYPE &&
    popupIdPattern.test(data.flowId || '') &&
    data.flowId === flowId &&
    data.provider === provider &&
    data.intent === intent &&
    allowedStatuses.has(data.status) &&
    (data.code === undefined ||
      (typeof data.code === 'string' && safeCodePattern.test(data.code))),
  )
}

export function launchOAuthPopup({
  url,
  provider,
  intent = 'connect',
  timeoutMs = 10 * 60 * 1000,
  verifyCompletion,
  closeGraceMs = 1_200,
  closedCompletionWaitMs = 4_000,
  verifyIntervalMs = 1_000,
  onWindowClosed,
}) {
  if (!allowedProviders.has(provider) || !allowedIntents.has(intent)) {
    throw new TypeError('Unsupported OAuth popup flow.')
  }
  if (activePopup) return { opened: false, reason: 'busy' }

  const flowId = createFlowId()
  const authorizationUrl = new URL(url)
  authorizationUrl.searchParams.set('popupId', flowId)
  let popup = null
  let intervalId
  let timeoutId
  let channel
  let messageHandler
  let channelHandler
  let resolveResult
  let settled = false
  let popupClosedAt
  let lastVerifyAt = 0
  let verifyPending = false
  const result = new Promise((resolve) => {
    resolveResult = resolve
  })

  const finish = (outcome) => {
    if (settled) return
    settled = true
    window.removeEventListener('message', messageHandler)
    if (intervalId !== undefined) window.clearInterval(intervalId)
    if (timeoutId !== undefined) window.clearTimeout(timeoutId)
    if (channelHandler) channel?.removeEventListener('message', channelHandler)
    channel?.close()
    if (activePopup === handle) activePopup = null
    if (outcome.status !== 'closed' && outcome.status !== 'cancelled') closePopup(popup)
    resolveResult(outcome)
  }

  const acceptCompletion = (data) => {
    if (!isValidCompletion(data, flowId, provider, intent)) return
    finish({
      status: data.status,
      provider,
      intent,
      ...(data.code ? { code: data.code } : {}),
    })
  }

  messageHandler = (event) => {
    const acceptedOrigins = new Set([authorizationUrl.origin, window.location.origin])
    if (event.source !== popup || !acceptedOrigins.has(event.origin)) return
    acceptCompletion(event.data)
  }
  channelHandler = (event) => acceptCompletion(event.data)

  if (typeof globalThis.BroadcastChannel === 'function') {
    try {
      channel = new globalThis.BroadcastChannel(`parentsos-oauth-${flowId}`)
      channel.addEventListener('message', channelHandler)
    } catch {
      channel?.close()
      channel = undefined
    }
  }

  // Register before opening to avoid losing an immediate local callback.
  window.addEventListener('message', messageHandler)
  try {
    popup = window.open(
      authorizationUrl.toString(),
      `parentsos-oauth-${flowId}`,
      popupFeatures,
    )
  } catch {
    popup = null
  }
  if (!popup) {
    window.removeEventListener('message', messageHandler)
    if (channelHandler) channel?.removeEventListener('message', channelHandler)
    channel?.close()
    return { opened: false, reason: 'blocked' }
  }

  const handle = {
    popup,
    flowId,
    result,
    focus() {
      try {
        if (!popup.closed) popup.focus()
      } catch {
        // The provider's page may not allow access to its window.
      }
    },
    cancel() {
      closePopup(popup)
      finish({ status: 'cancelled', provider, intent })
    },
  }
  activePopup = handle

  intervalId = window.setInterval(() => {
    let closed = false
    try {
      closed = popup.closed
    } catch {
      // The `closed` property is normally readable across origins.
    }
    if (!closed) {
      popupClosedAt = undefined
      return
    }
    if (popupClosedAt === undefined) {
      popupClosedAt = Date.now()
      onWindowClosed?.()
    }
    const closedFor = Date.now() - popupClosedAt
    if (closedFor < closeGraceMs) return

    if (verifyCompletion && closedFor < closedCompletionWaitMs) {
      if (verifyPending || Date.now() - lastVerifyAt < verifyIntervalMs) return
      verifyPending = true
      lastVerifyAt = Date.now()
      Promise.resolve()
        .then(verifyCompletion)
        .then((completed) => {
          verifyPending = false
          if (completed) {
            finish({ status: 'success', provider, intent, verifiedByStatus: true })
          } else if (Date.now() - popupClosedAt >= closedCompletionWaitMs) {
            finish({ status: 'closed', provider, intent })
          }
        })
        .catch(() => {
          verifyPending = false
          if (Date.now() - popupClosedAt >= closedCompletionWaitMs) {
            finish({ status: 'closed', provider, intent })
          }
        })
      return
    }
    finish({ status: 'closed', provider, intent })
  }, 300)
  timeoutId = window.setTimeout(
    () => finish({ status: 'timeout', provider, intent }),
    timeoutMs,
  )

  return {
    opened: true,
    flowId,
    popup,
    result,
    focus: handle.focus,
    cancel: handle.cancel,
  }
}

export function parseOAuthReturn(search) {
  const params = new URLSearchParams(search)
  const provider = params.get('oauthProvider')
  const status = params.get('oauthStatus')
  const intent = params.get('oauthIntent')
  const code = params.get('oauthCode') || undefined
  if (
    !allowedProviders.has(provider) ||
    status !== 'failure' ||
    !allowedIntents.has(intent) ||
    (code && !safeCodePattern.test(code))
  )
    return null

  return { provider, status, intent, ...(code ? { code } : {}) }
}
