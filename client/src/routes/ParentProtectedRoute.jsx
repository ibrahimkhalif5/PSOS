// Only signed-in parents can pass
import { useEffect, useState } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Loading } from '../components/common/Loading'
import { getAuthenticatedAccount } from '../features/auth/services/parentAuthService'

export default function ParentProtectedRoute() {
  const location = useLocation()
  const [status, setStatus] = useState('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAuthenticatedAccount()
      .then((account) => {
        if (active) setStatus(account?.id ? 'parent' : 'unauthenticated')
      })
      .catch((error) => {
        if (active) setStatus(error.status === 401 ? 'unauthenticated' : 'unavailable')
      })
    return () => {
      active = false
    }
  }, [attempt])

  if (status === 'checking') return <Loading label="Checking your account" />
  if (status === 'unauthenticated')
    return (
      <Navigate to="/login" replace state={{ from: location, sessionExpired: true }} />
    )
  if (status === 'admin') return <Navigate to="/admin/dashboard" replace />
  if (status === 'unavailable') {
    return (
      <section className="parent-auth-unavailable">
        <div>
          <h1>We couldn’t verify your session.</h1>
          <p>
            Parent dashboard access is checked by the ParentsOS authentication service.
            Please try again when it’s available.
          </p>
          <button
            className="button"
            type="button"
            onClick={() => {
              setStatus('checking')
              setAttempt((value) => value + 1)
            }}
          >
            Try again
          </button>
        </div>
      </section>
    )
  }
  return <Outlet />
}
