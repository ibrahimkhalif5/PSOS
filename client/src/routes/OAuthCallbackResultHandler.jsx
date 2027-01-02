// Shows the result after Google connects
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { showError, showWarning } from '../components/ui/notifications/toastService'
import { getOAuthCallbackFailureMessage } from '../features/parent/services/oauthMessages'
import { parseOAuthReturn } from '../features/parent/services/oauthPopup'

export function OAuthCallbackResultHandler() {
  const location = useLocation()
  const navigate = useNavigate()
  const handledReturn = useRef('')

  useEffect(() => {
    const result = parseOAuthReturn(location.search)
    if (!result || handledReturn.current === location.search) return
    handledReturn.current = location.search

    const remaining = new URLSearchParams(location.search)
    for (const key of ['oauthProvider', 'oauthStatus', 'oauthIntent', 'oauthCode']) {
      remaining.delete(key)
    }
    navigate(
      {
        pathname: location.pathname,
        search: remaining.size ? `?${remaining}` : '',
        hash: location.hash,
      },
      { replace: true },
    )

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
