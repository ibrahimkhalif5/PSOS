import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Mail } from 'lucide-react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { ParentAuthCard } from '../../auth/components/ParentAuthCard'
import { getAuthenticatedAccount, logoutParent } from '../../auth/services/parentAuthService'
import { acceptHouseholdInvitation } from '../services/invitationService'
import { getInvitationReturnLocation, getInvitationTokenFromHash } from '../services/invitationContext'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'

export function InvitationAccessActions({ returnLocation }) {
  return <div className="invitation-access-primary-actions">
    <Link className="ps-confirm-button ps-confirm-button--cancel" to="/login" state={{ from: returnLocation }}>Log In</Link>
    <Link className="ps-confirm-button ps-confirm-button--confirm" to="/register" state={{ from: returnLocation }}>Create Account</Link>
  </div>
}

export function InvitationAccessDialog({ open, onOpenChange, returnLocation }) {
  return <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="ps-confirm-overlay" />
      <AlertDialog.Content className="ps-confirm-dialog invitation-access-dialog" onPointerDownOutside={(event) => event.preventDefault()}>
        <p className="ps-confirm-eyebrow">HOUSEHOLD INVITATION</p>
        <AlertDialog.Title className="ps-confirm-title">You’ve been invited to join ParentSOS!</AlertDialog.Title>
        <AlertDialog.Description className="ps-confirm-description">
          Sign in with the email address that received the invitation, or create an account and verify your email.
        </AlertDialog.Description>
        <div className="invitation-dialog-actions">
          <AlertDialog.Cancel asChild><button className="ps-confirm-button ps-confirm-button--cancel" type="button">Not now</button></AlertDialog.Cancel>
          <InvitationAccessActions returnLocation={returnLocation} />
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
}

export default function AcceptInvitationPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { pathname, search, hash } = location
  const token = useMemo(() => getInvitationTokenFromHash(hash), [hash])
  const returnLocation = useMemo(() => getInvitationReturnLocation({ pathname, search, hash }), [hash, pathname, search])
  const [account, setAccount] = useState(null)
  const [checking, setChecking] = useState(true)
  const [accountCheckUnavailable, setAccountCheckUnavailable] = useState(false)
  const [accountCheckAttempt, setAccountCheckAttempt] = useState(0)
  const [accessDialogOpen, setAccessDialogOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')
  const [accepted] = useState(Boolean(location.state?.accepted))
  const tokenFormatValid = /^[A-Za-z0-9_-]{43}$/.test(token)

  useEffect(() => {
    let active = true
    getAuthenticatedAccount().then((currentAccount) => {
      if (!active) return
      if (currentAccount?.id) setAccount(currentAccount)
      else if (tokenFormatValid) setAccessDialogOpen(true)
    }).catch((requestError) => {
      if (!active) return
      if (requestError.status === 401) {
        if (tokenFormatValid) setAccessDialogOpen(true)
      } else {
        const message = 'We couldn’t verify your account. Please try again.'
        setError(message)
        setAccountCheckUnavailable(true)
        showError('Invitation Could Not Be Loaded', message, { id: 'invitation-account-check-error' })
      }
    }).finally(() => {
      if (active) setChecking(false)
    })
    return () => { active = false }
  }, [accountCheckAttempt, navigate, returnLocation, tokenFormatValid])

  useEffect(() => {
    if (checking || accepted || token) return
    const message = 'This invitation link is incomplete. Ask the person who invited you to send it again.'
    showError('Invitation Link Invalid', message, { id: 'invitation-token-missing' })
  }, [accepted, checking, token])

  async function acceptInvitation(event) {
    event.preventDefault()
    setError('')
    setErrorCode('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      const message = 'This invitation link is incomplete. Ask the person who invited you to send a new one.'
      setError(message)
      showError('Invitation Link Invalid', message, { id: 'invitation-token-invalid' })
      return
    }

    setBusy(true)
    const toastId = showLoading('Accepting invitation…', 'Verifying the invitation for your account.')
    try {
      await acceptHouseholdInvitation(token)
      updateToast(toastId, 'success', 'Invitation Accepted', 'You joined the household.')
      navigate('/parent/dashboard', { replace: true })
    } catch (requestError) {
      if (requestError.status === 401) {
        updateToast(toastId, 'warning', 'Sign In Required', 'Please sign in again to accept this invitation.')
        navigate('/login', { replace: true, state: { from: returnLocation } })
        return
      }
      setErrorCode(requestError.code || '')
      const message = requestError.code === 'EMAIL_NOT_VERIFIED'
        ? 'Verify your ParentSOS email address before accepting this invitation.'
        : requestError.code === 'INVITATION_EMAIL_MISMATCH'
          ? 'This invitation was sent to a different email address. Sign out and use the invited account.'
          : requestError.code === 'INVALID_INVITATION_TOKEN'
            ? 'This invitation is invalid, expired, cancelled, or already used. Ask the inviter to send a new invitation.'
            : requestError.code === 'HOUSEHOLD_MEMBERSHIP_CONFLICT'
              ? 'This account or household already has another household membership.'
              : 'We couldn’t accept this invitation. Please try again.'
      setError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Accepted', message)
    } finally {
      setBusy(false)
    }
  }

  async function switchAccount() {
    setError('')
    const toastId = showLoading('Signing out…', 'Preparing to sign in with the invited account.')
    try {
      await logoutParent()
      updateToast(toastId, 'success', 'Signed Out', 'Sign in with the email address that received the invitation.')
      navigate('/login', { replace: true, state: { from: returnLocation } })
    } catch {
      const message = 'We couldn’t switch accounts. Please try again.'
      setError(message)
      updateToast(toastId, 'error', 'Could Not Switch Accounts', message)
    }
  }

  const verifyLink = `/verify-email${account?.email ? `?email=${encodeURIComponent(account.email)}` : ''}`

  return <>
    <ParentAuthCard pageClassName="invitation-review-page" eyebrow="HOUSEHOLD INVITATION" title="Review your invitation" description="You’ve been invited to join a ParentSOS household as a co-parent.">
    <section className="invitation-review-summary" aria-label="Invitation details">
      <h2>Invitation details</h2>
      <dl>
        <div><dt>Your role</dt><dd>Co-parent</dd></div>
        <div><dt>Account</dt><dd>{account?.email || 'Sign in with the invited email'}</dd></div>
      </dl>
      {!account && <p className="invitation-preview-limitation">Sign in with the email address that received this invitation.</p>}
    </section>
    {checking && <p className="parent-form-message" role="status">Checking your ParentSOS account…</p>}
    {accountCheckUnavailable && <button className="text-button invitation-retry" type="button" onClick={() => { setChecking(true); setAccountCheckUnavailable(false); setError(''); setAccount(null); setAccountCheckAttempt((value) => value + 1) }}>Try account check again</button>}
    {!checking && !token && <p className="parent-form-message is-error" role="alert">This invitation link is incomplete. Ask the person who invited you to send it again.</p>}
    {!checking && !tokenFormatValid && token && <p className="parent-form-message is-error" role="alert">This invitation link is invalid. Ask the inviter to send a new invitation.</p>}
    {!checking && accepted && <p className="parent-form-message is-success" role="status"><Mail size={16} /> Your invitation was accepted successfully.</p>}
    {!checking && error && <p className="parent-form-message is-error" role="alert">{error}</p>}
    {!checking && !account && tokenFormatValid && <div className="invitation-access-actions-inline">
      <button className="button small-parent-button" type="button" onClick={() => setAccessDialogOpen(true)}>Log In or Create Account</button>
    </div>}
    {!checking && account && tokenFormatValid && !accepted && <div className="parent-auth-form invitation-review-actions">
      <p className="parent-inline-notice" role="status">Signed in as <b>{account.email}</b>.</p>
      {errorCode === 'EMAIL_NOT_VERIFIED' && <>
        <Link className="button parent-submit parent-auth-link-button" to={verifyLink} state={{ from: returnLocation }}>Continue to email verification <ArrowRight size={16} /></Link>
        <p className="parent-api-note">Keep this invitation tab open. Complete verification in a separate tab, then return here to accept without reopening the invitation email.</p>
      </>}
      {errorCode === 'INVITATION_EMAIL_MISMATCH' && <button className="button parent-submit" type="button" onClick={switchAccount}>Sign out and use invited account <ArrowRight size={16} /></button>}
      {errorCode !== 'EMAIL_NOT_VERIFIED' && errorCode !== 'INVITATION_EMAIL_MISMATCH' && tokenFormatValid && <form onSubmit={acceptInvitation}><button className="button parent-submit" type="submit" disabled={busy}>{busy ? 'Accepting…' : 'Accept Invitation'} <ArrowRight size={16} /></button></form>}
      <p className="parent-auth-switch"><Link to="/login" state={{ from: returnLocation }}>Use a different account</Link></p>
    </div>}
    </ParentAuthCard>
    {!checking && !account && tokenFormatValid && <InvitationAccessDialog open={accessDialogOpen} onOpenChange={setAccessDialogOpen} returnLocation={returnLocation} />}
  </>
}
