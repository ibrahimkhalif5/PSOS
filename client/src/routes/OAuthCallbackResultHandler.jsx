import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { showError, showWarning } from '../components/ui/notifications/toastService'
import { parseOAuthReturn } from '../services/oauthPopup'
import { getOAuthCallbackFailureMessage } from '../features/parent/services/oauthMessages'

export function OAuthCallbackResultHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const result = parseOAuthReturn(location.search)
    if (!result) return

    const remaining = new URLSearchParams(location.search)
    for (const key of ['oauthProvider', 'oauthStatus', 'oauthIntent', 'oauthCode']) {
      remaining.delete(key)
    }
    navigate({
      pathname: location.pathname,
      search: remaining.size ? `?${remaining}` : '',
      hash: location.hash,
    }, { replace: true })

    const message = getOAuthCallbackFailureMessage(result.provider, {
      code: result.code,
    })
    if (result.code?.endsWith('_AUTHORIZATION_CANCELLED')) {
      showWarning('Authorization not completed', message)
    } else {
      showError('Authorization could not be completed', message)
    }
  }, [location.hash, location.pathname, location.search, navigate])

  return null
}
