import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Mail } from 'lucide-react'
import { ParentAuthCard } from '../../auth/components/ParentAuthCard'
import { getAuthenticatedAccount, logoutParent } from '../../auth/services/parentAuthService'
import { acceptHouseholdInvitation } from '../services/invitationService'
import { getInvitationReturnLocation, getInvitationTokenFromHash } from '../services/invitationContext'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'

export default function AcceptInvitationPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { pathname, search, hash } = location
  const token = useMemo(() => getInvitationTokenFromHash(hash), [hash])
  const returnLocation = useMemo(() => getInvitationReturnLocation({ pathname, search, hash }), [hash, pathname, search])
  const [account, setAccount] = useState(null)
  const [checking, setChecking] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')
  const [accepted, setAccepted] = useState(Boolean(location.state?.accepted))

  useEffect(() => {
    let active = true
    getAuthenticatedAccount().then((currentAccount) => {
      if (!active) return
      if (currentAccount?.id) setAccount(currentAccount)
      else navigate('/login', { replace: true, state: { from: returnLocation } })
    }).catch((requestError) => {
      if (!active) return
      if (requestError.status === 401) {
        navigate('/login', { replace: true, state: { from: returnLocation } })
      } else {
        const message = requestError.message || 'ParentSOS could not verify your account. Please try again.'
        setError(message)
        showError('Invitation Could Not Be Loaded', message, { id: 'invitation-account-check-error' })
      }
    }).finally(() => {
      if (active) setChecking(false)
    })
    return () => { active = false }
  }, [navigate, returnLocation])

  useEffect(() => {
    if (checking || accepted || token) return
    const message = 'This invitation link does not contain a token. Open the original invitation email to continue.'
    showError('Invitation Link Invalid', message, { id: 'invitation-token-missing' })
  }, [accepted, checking, token])

  async function acceptInvitation(event) {
    event.preventDefault()
    setError('')
    setErrorCode('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
      const message = 'This invitation link is missing a valid token. Open the original invitation email to request a new link.'
      setError(message)
      showError('Invitation Link Invalid', message, { id: 'invitation-token-invalid' })
      return
    }

    setBusy(true)
    const toastId = showLoading('Accepting invitation…', 'Verifying the invitation for your account.')
    try {
      await acceptHouseholdInvitation(token)
      setAccepted(true)
      updateToast(toastId, 'success', 'Invitation Accepted', 'You joined the household.')
      navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true, state: { accepted: true } })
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
            ? 'This invitation is invalid, expired, cancelled, or already used.'
            : requestError.code === 'HOUSEHOLD_MEMBERSHIP_CONFLICT'
              ? 'This account or household already has another household membership.'
              : requestError.message || 'The invitation could not be accepted. Please try again.'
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
    } catch (requestError) {
      const message = requestError.message || 'The current account could not be signed out.'
      setError(message)
      updateToast(toastId, 'error', 'Could Not Switch Accounts', message)
    }
  }

  const verifyLink = `/verify-email${account?.email ? `?email=${encodeURIComponent(account.email)}` : ''}`

  return <ParentAuthCard eyebrow="Household invitation" title={accepted ? 'You’ve joined the household.' : 'Accept your invitation.'} description={checking ? 'Checking your ParentSOS account.' : 'A verified ParentSOS account matching the invited email is required.'}>
    {checking && <p className="parent-form-message" role="status">Checking your account…</p>}
    {!checking && accepted && <div className="parent-auth-form"><p className="parent-form-message is-success" role="status"><Mail size={16} /> Your invitation was accepted successfully.</p><Link className="button parent-submit parent-auth-link-button" to="/parent/family">Open your household <ArrowRight size={16} /></Link></div>}
    {!checking && !accepted && <div className="parent-auth-form">
      {!token && <p className="parent-form-message is-error" role="alert">This invitation link does not contain a token. Open the original invitation email to continue.</p>}
      {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
      {errorCode === 'EMAIL_NOT_VERIFIED' && <>
        <Link className="button parent-submit parent-auth-link-button" to={verifyLink} state={{ from: returnLocation }}>Continue to email verification <ArrowRight size={16} /></Link>
        <p className="parent-api-note">Keep this invitation tab open. Complete verification in a separate tab, then return here to accept without reopening the invitation email.</p>
      </>}
      {errorCode === 'INVITATION_EMAIL_MISMATCH' && <button className="button parent-submit" type="button" onClick={switchAccount}>Sign out and use invited account <ArrowRight size={16} /></button>}
      {!errorCode && token && <form onSubmit={acceptInvitation}><button className="button parent-submit" type="submit" disabled={busy}>{busy ? 'Accepting…' : 'Accept invitation'} <ArrowRight size={16} /></button></form>}
      <p className="parent-auth-switch"><Link to="/login" state={{ from: returnLocation }}>Sign in to another account</Link></p>
    </div>}
  </ParentAuthCard>
}
