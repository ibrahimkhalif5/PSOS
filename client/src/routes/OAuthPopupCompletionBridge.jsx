// Closes the Google pop-up
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  beginOAuthPopupCompletionBridge,
  readOAuthPopupResult,
} from '../features/parent/services/oauthPopupCompletion'

export default function OAuthPopupCompletionBridge() {
  const { search } = useLocation()
  const [closeBlocked, setCloseBlocked] = useState(false)
  const result = useMemo(() => readOAuthPopupResult(search), [search])

  useEffect(() => {
    if (!result) return undefined
    return beginOAuthPopupCompletionBridge(result, {
      onCloseBlocked: () => setCloseBlocked(true),
    })
  }, [result])

  if (result && !closeBlocked) {
    return (
      <main className="oauth-popup-bridge" aria-live="polite">
        Finishing authorization…
      </main>
    )
  }

  return (
    <main className="oauth-popup-bridge" aria-live="polite">
      <p>
        {result?.status === 'success'
          ? 'Authorization is complete. You can close this window.'
          : 'Authorization could not be completed. You can close this window and return to ParentsOS.'}
      </p>
      <button type="button" onClick={() => window.close()}>
        Close window
      </button>
    </main>
  )
}
