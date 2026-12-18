export const OAUTH_CALLBACK_MESSAGE_TYPE = 'parentsos:oauth-callback'

const popupFeatures = 'popup=yes,width=620,height=760,resizable=yes,scrollbars=yes'
const allowedProviders = new Set(['gmail', 'calendar'])
const allowedIntents = new Set(['connect', 'write'])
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
    // A provider may have navigated the popup to a cross-origin document.
  }
}

export function launchOAuthPopup({
  url,
  provider,
  intent = 'connect',
  timeoutMs = 10 * 60 * 1000,
  verifyCompletion,
  closeGraceMs = 1200,
  closedCompletionWaitMs = 8000,
  verifyIntervalMs = 1000,
}) {
  if (!allowedProviders.has(provider) || !allowedIntents.has(intent)) {
    throw new TypeError('Unsupported OAuth popup flow.')
  }
  if (activePopup) return { opened: false, reason: 'busy' }

  const flowId = createFlowId()
  const authorizationUrl = new URL(url)
  authorizationUrl.searchParams.set('popupId', flowId)
  const popupName = `parentsos-oauth-${flowId}`
  const popup = window.open(authorizationUrl.toString(), popupName, popupFeatures)
  if (!popup) return { opened: false, reason: 'blocked' }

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
  const result = new Promise((resolve) => { resolveResult = resolve })

  const finish = (outcome) => {
    if (settled) return
    settled = true
    window.removeEventListener('message', messageHandler)
    window.clearInterval(intervalId)
    window.clearTimeout(timeoutId)
    channel?.close()
    if (activePopup === handle) activePopup = null
    if (outcome.status !== 'closed' && outcome.status !== 'cancelled') closePopup(popup)
    resolveResult(outcome)
  }

  const handle = {
    popup,
    result,
    cancel() {
      closePopup(popup)
      finish({ status: 'cancelled' })
    },
  }
  activePopup = handle

  messageHandler = (event) => {
    if (
      event.origin !== authorizationUrl.origin ||
      event.source !== popup
    ) return
    acceptCompletion(event.data)
  }

  const acceptCompletion = (data) => {
    if (
      !data ||
      data.type !== OAUTH_CALLBACK_MESSAGE_TYPE ||
      data.flowId !== flowId ||
      data.provider !== provider ||
      data.intent !== intent ||
      !['success', 'failure'].includes(data.status) ||
      (data.code !== undefined && typeof data.code !== 'string')
    ) return

    finish({
      status: data.status,
      provider,
      intent,
      code: data.code,
    })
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

  window.addEventListener('message', messageHandler)
  intervalId = window.setInterval(() => {
    let closed = false
    try {
      closed = popup.closed
    } catch {
      // The closed property is normally readable cross-origin; ignore transient access errors.
    }
    if (!closed) {
      popupClosedAt = undefined
      return
    }
    if (popupClosedAt === undefined) popupClosedAt = Date.now()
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
    cancel: handle.cancel,
  }
}

export function parseOAuthReturn(search) {
  const params = new URLSearchParams(search)
  const provider = params.get('oauthProvider')
  const status = params.get('oauthStatus')
  const intent = params.get('oauthIntent')
  if (
    !allowedProviders.has(provider) ||
    status !== 'failure' ||
    !allowedIntents.has(intent)
  ) return null

  return {
    provider,
    status,
    intent,
    code: params.get('oauthCode') || undefined,
  }
}
