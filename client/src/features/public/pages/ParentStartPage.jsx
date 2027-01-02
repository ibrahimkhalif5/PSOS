// Get started
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loading } from '../../../components/common/Loading'
import { getAuthenticatedAccount } from '../../auth/services/parentAuthService'

export default function ParentStartPage() {
  const navigate = useNavigate()
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getAuthenticatedAccount()
      .then((account) => {
        if (!active) return
        if (account?.id) {
          navigate('/parent/dashboard', { replace: true })
          return
        }
        setError('We could not verify your account. Please try again.')
      })
      .catch((requestError) => {
        if (!active) return
        if (requestError.status === 401) {
          navigate('/login', {
            replace: true,
            state: { parentSessionCheckedUnauthenticated: true },
          })
          return
        }
        setError(
          requestError.message ||
            'ParentsOS could not check your session. Please try again.',
        )
      })
    return () => {
      active = false
    }
  }, [attempt, navigate])

  if (error) {
    return (
      <section className="parent-auth-unavailable">
        <div>
          <h1>We couldn’t check your session.</h1>
          <p>{error}</p>
          <button
            className="button"
            type="button"
            onClick={() => {
              setError('')
              setAttempt((value) => value + 1)
            }}
          >
            Try again
          </button>
        </div>
      </section>
    )
  }

  return <Loading label="Checking your ParentsOS session" />
}
