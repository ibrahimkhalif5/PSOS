// Finish sign-in
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Loading } from '../../../components/common/Loading'
import { getAuthenticatedAccount } from '../services/parentAuthService'
import { getParentReturnPath } from '../services/authNavigation'
import { showError } from '../../../components/ui/notifications/toastService'

export default function AuthCallback() {
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    getAuthenticatedAccount()
      .then((account) => {
        if (mounted)
          navigate(account?.id ? getParentReturnPath(location.state?.from) : '/login', {
            replace: true,
          })
      })
      .catch((requestError) => {
        if (mounted) {
          setError(requestError.message)
          showError('Sign-In Could Not Be Completed', requestError.message, {
            id: 'auth-callback-error',
          })
        }
      })
    return () => {
      mounted = false
    }
  }, [location.state, navigate])

  if (!error) return <Loading label="Finishing sign-in" />
  return (
    <section className="parent-auth-unavailable">
      <div>
        <h1>Sign-in wasn’t completed.</h1>
        <p>{error}</p>
        <Link className="button" to="/login" state={{ from: location.state?.from }}>
          Return to sign in
        </Link>
      </div>
    </section>
  )
}
