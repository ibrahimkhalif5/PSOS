import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { readOAuthPopupResult } from '../services/oauthPopupCompletion'

export default function OAuthPopupCompletionBridge() {
  const { search } = useLocation()
  const [closeBlocked, setCloseBlocked] = useState(false)
  const result = useMemo(() => readOAuthPopupResult(search), [search])

  useEffect(() => {
    if (!result) return undefined

    let channel
    try {
      channel = new BroadcastChannel(`parentsos-oauth-${result.flowId}`)
      channel.postMessage(result)
    } catch {
      channel?.close()
      channel = undefined
    }

    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(result, window.location.origin)
      }
    } catch {
      // The opener may have been isolated by the provider's COOP policy.
    }

    const closeTimer = window.setTimeout(() => {
      try {
        window.close()
      } catch {
        setCloseBlocked(true)
      }
      window.setTimeout(() => {
        if (!window.closed) setCloseBlocked(true)
      }, 500)
    }, 0)

    return () => {
      window.clearTimeout(closeTimer)
      channel?.close()
    }
  }, [result])

  if (result && !closeBlocked) return <main className="oauth-popup-bridge" aria-live="polite">
    Finishing authorization…
  </main>

  return <main className="oauth-popup-bridge" aria-live="polite">
    <p>{result?.status === 'success'
      ? 'Authorization is complete. You can close this window.'
      : 'Authorization could not be completed. You can close this window and return to ParentSOS.'}</p>
    <button type="button" onClick={() => window.close()}>Close window</button>
  </main>
}
