// Accept co-parent invitation
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  Clock3,
  House,
  Mail,
  MailCheck,
  UserRound,
} from 'lucide-react'
import { AuthPhotoPage } from '../../auth/components/AuthPhotoPage'
import {
  getAuthenticatedAccount,
  logoutParent,
} from '../../auth/services/parentAuthService'
import { acceptHouseholdInvitation } from '../services/invitationService'
import {
  getInvitationReturnLocation,
  getInvitationTokenFromHash,
} from '../services/invitationContext'
import {
  showSuccess,
  showWarning,
} from '../../../components/ui/notifications/toastService'

const joining = [
  {
    icon: House,
    title: 'One shared household',
    text: 'The same family, seen by both of you',
  },
  {
    icon: UserRound,
    title: 'Your own sign-in',
    text: 'You use your own email and password',
  },
  { icon: Check, title: 'You decide', text: 'You join only when you accept' },
]

// Page layout
function InvitationPage(page) {
  return (
    <AuthPhotoPage
      {...page}
      photo="/assets/parentsos-family-1.png"
      photoOnPhone
      backTo="/"
      backLabel="Back to Home"
      asideLabel="What joining means"
      aside={joining.map(({ icon: Icon, title, text }) => (
        <li key={title}>
          <i aria-hidden="true">
            <Icon size={20} />
          </i>
          <span>
            <b>{title}</b>
            <small>{text}</small>
          </span>
        </li>
      ))}
    />
  )
}

// Sign in or register
export function InvitationAccessActions({ returnLocation }) {
  return (
    <>
      <Link className="auth-photo-button" to="/register" state={{ from: returnLocation }}>
        Create an account <ArrowRight size={20} aria-hidden="true" />
      </Link>
      <Link
        className="auth-photo-button is-plain"
        to="/login"
        state={{ from: returnLocation }}
      >
        I already have an account
      </Link>
      <p className="auth-photo-hint">
        <Mail size={20} aria-hidden="true" />
        Use the email address that received the invitation.
      </p>
    </>
  )
}

// Invitation details
export function InvitationReview({
  account,
  state,
  error,
  busy,
  returnLocation,
  onAccept,
  onSwitchAccount,
  onRetry,
}) {
  const message = error && (
    <p className="auth-photo-message is-error" role="alert">
      {error}
    </p>
  )

  if (state === 'link-refused')
    return (
      <InvitationPage
        icon={Clock3}
        tone="yellow"
        title="This invitation no longer works"
        lead="It may be too old, cancelled or already used. Ask the person who invited you to send a new one."
      />
    )

  if (state === 'checking')
    return (
      <InvitationPage
        title="You’re invited to share the family load."
        lead="You’ve been invited to join a ParentsOS household as a co-parent."
      >
        <p className="auth-photo-message" role="status">Checking your account…</p>
      </InvitationPage>
    )

  if (state === 'check-failed')
    return (
      <InvitationPage
        title="You’re invited to share the family load."
        lead="You’ve been invited to join a ParentsOS household as a co-parent."
      >
        <p className="auth-photo-message is-error" role="alert">
          We couldn’t check your account. Please try again.
        </p>
        <button className="auth-photo-button" type="button" onClick={onRetry}>
          Try again
        </button>
      </InvitationPage>
    )

  if (!account)
    return (
      <InvitationPage
        title="You’re invited to share the family load."
        lead="You’ve been invited to join a ParentsOS household as a co-parent."
      >
        <InvitationAccessActions returnLocation={returnLocation} />
      </InvitationPage>
    )

  if (state === 'wrong-email')
    return (
      <InvitationPage
        icon={Mail}
        tone="terracotta"
        title="This invitation is for a different email"
        lead={
          <>
            You’re signed in as <b>{account.email}</b>. Sign in with the email address
            that received the invitation.
          </>
        }
      >
        {message}
        <button
          className="auth-photo-button"
          type="button"
          onClick={onSwitchAccount}
          disabled={busy}
        >
          {busy ? (
            'Signing out…'
          ) : (
            <>
              Switch account <ArrowRight size={20} aria-hidden="true" />
            </>
          )}
        </button>
      </InvitationPage>
    )

  if (state === 'not-verified')
    return (
      <InvitationPage
        icon={MailCheck}
        title="Verify your email first"
        lead={
          <>
            We need to know that <b>{account.email}</b> is yours. Verify it, then come
            back to accept the invitation.
          </>
        }
      >
        <Link
          className="auth-photo-button"
          to={`/verify-email?email=${encodeURIComponent(account.email)}`}
          state={{ from: returnLocation }}
        >
          Verify my email <ArrowRight size={20} aria-hidden="true" />
        </Link>
        <p className="auth-photo-hint">
          <Mail size={20} aria-hidden="true" />
          Keep the invitation email. You can open its link again.
        </p>
      </InvitationPage>
    )

  return (
    <InvitationPage
      title="Ready to join the household?"
      lead="You’ve been invited to join as a co-parent."
    >
      <div className="auth-photo-account">
        <i aria-hidden="true">{account.email.charAt(0).toUpperCase()}</i>
        <span>
          <small>Signed in as</small>
          <b>{account.email}</b>
        </span>
        <button type="button" onClick={onSwitchAccount} disabled={busy}>Not you?</button>
      </div>
      {message}
      <button
        className="auth-photo-button"
        type="button"
        onClick={onAccept}
        disabled={busy}
      >
        {busy ? (
          'Please wait…'
        ) : (
          <>
            Accept invitation <ArrowRight size={20} aria-hidden="true" />
          </>
        )}
      </button>
      <Link className="auth-photo-button is-plain" to="/parent/dashboard">Not now</Link>
    </InvitationPage>
  )
}

const refusedStates = {
  EMAIL_NOT_VERIFIED: 'not-verified',
  INVITATION_EMAIL_MISMATCH: 'wrong-email',
  INVALID_INVITATION_TOKEN: 'link-refused',
}

export default function AcceptInvitationPage() {
  const { pathname, search, hash } = useLocation()
  const navigate = useNavigate()
  const token = useMemo(() => getInvitationTokenFromHash(hash), [hash])
  const returnLocation = useMemo(
    () => getInvitationReturnLocation({ pathname, search, hash }),
    [hash, pathname, search],
  )
  const [account, setAccount] = useState(null)
  const [state, setState] = useState('checking')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const tokenFormatValid = /^[A-Za-z0-9_-]{43}$/.test(token)

  useEffect(() => {
    if (!tokenFormatValid) return undefined
    let active = true
    getAuthenticatedAccount()
      .then((currentAccount) => {
        if (!active) return
        setAccount(currentAccount?.id ? currentAccount : null)
        setState('ready')
      })
      .catch((requestError) => {
        if (active) setState(requestError.status === 401 ? 'ready' : 'check-failed')
      })
    return () => {
      active = false
    }
  }, [attempt, tokenFormatValid])

  // Accept invitation
  async function acceptInvitation() {
    setError('')
    setBusy(true)
    try {
      await acceptHouseholdInvitation(token)
      showSuccess('Invitation Accepted', 'You joined the household.')
      navigate('/parent/dashboard', { replace: true })
    } catch (requestError) {
      if (requestError.status === 401) {
        showWarning('Sign In Required', 'Please sign in again to accept this invitation.')
        navigate('/login', { replace: true, state: { from: returnLocation } })
      } else if (refusedStates[requestError.code])
        setState(refusedStates[requestError.code])
      else
        setError(
          requestError.code === 'HOUSEHOLD_MEMBERSHIP_CONFLICT'
            ? 'This account or household already has another household membership.'
            : 'We couldn’t accept this invitation. Please try again.',
        )
    } finally {
      setBusy(false)
    }
  }

  // Use another account
  async function switchAccount() {
    setError('')
    setBusy(true)
    try {
      await logoutParent()
      navigate('/login', { replace: true, state: { from: returnLocation } })
    } catch {
      setError('We couldn’t switch accounts. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <InvitationReview
      account={account}
      state={tokenFormatValid ? state : 'link-refused'}
      error={error}
      busy={busy}
      returnLocation={returnLocation}
      onAccept={acceptInvitation}
      onSwitchAccount={switchAccount}
      onRetry={() => {
        setState('checking')
        setAttempt((value) => value + 1)
      }}
    />
  )
}
