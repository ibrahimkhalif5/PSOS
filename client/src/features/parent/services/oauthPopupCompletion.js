import { OAUTH_CALLBACK_MESSAGE_TYPE } from './oauthPopup'

const popupIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const providers = new Set(['gmail', 'calendar'])
const intents = new Set(['connect', 'write'])
const statuses = new Set(['success', 'failure'])
const safeCodePattern = /^[A-Z0-9_]{1,100}$/

export function readOAuthPopupResult(search) {
  const params = new URLSearchParams(search)
  const flowId = params.get('flowId')
  const provider = params.get('provider')
  const intent = params.get('intent')
  const status = params.get('status')
  const code = params.get('code') || undefined

  if (
    !popupIdPattern.test(flowId || '') ||
    !providers.has(provider) ||
    !intents.has(intent) ||
    !statuses.has(status) ||
    (code !== undefined && !safeCodePattern.test(code))
  )
    return null

  return {
    type: OAUTH_CALLBACK_MESSAGE_TYPE,
    flowId,
    provider,
    intent,
    status,
    ...(code ? { code } : {}),
  }
}

export function beginOAuthPopupCompletionBridge(
  result,
  { onCloseBlocked = () => {}, browser = window } = {},
) {
  let channel
  let closeCheckTimer
  let active = true
  try {
    channel = new browser.BroadcastChannel(`parentsos-oauth-${result.flowId}`)
    channel.postMessage(result)
  } catch {
    channel?.close()
    channel = undefined
  }

  try {
    if (browser.opener && !browser.opener.closed) {
      browser.opener.postMessage(result, browser.location.origin)
    }
  } catch {
    // The opener may have been separated by a provider or COOP boundary.
  }

  const closeTimer = browser.setTimeout(() => {
    try {
      browser.close()
    } catch {
      if (active) onCloseBlocked()
    }
    closeCheckTimer = browser.setTimeout(() => {
      try {
        if (active && !browser.closed) onCloseBlocked()
      } catch {
        if (active) onCloseBlocked()
      }
    }, 500)
  }, 0)

  return () => {
    active = false
    browser.clearTimeout(closeTimer)
    if (closeCheckTimer !== undefined) browser.clearTimeout(closeCheckTimer)
    channel?.close()
  }
}
