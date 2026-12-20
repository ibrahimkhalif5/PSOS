import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { Check, ChevronDown, Home, Mail, Pencil, Plus, Trash2, UsersRound, X } from 'lucide-react'
import { createHousehold, getMyHousehold } from '../services/householdService'
import { createFamilyMember, deleteFamilyMember, getFamilyMember, listFamilyMembers, updateFamilyMember } from '../services/familyMemberService'
import { getDashboardData } from '../services/dashboardService'
import { acceptHouseholdInvitation, cancelHouseholdInvitation, createHouseholdInvitation, getHouseholdInvitationStatus, removeHouseholdCoParent } from '../services/invitationService'
import { getPendingInvitations, getVisibleInvitationHistory, isPendingInvitationForRemovedCoParent } from '../services/invitationPresentation'
import { createHouseholdInvitationUnlessSelf, SELF_INVITATION_MESSAGE } from '../services/householdInvitationValidation'
import { createFamilyMemberTransferAction } from './familyMemberRemovalCopy'
import { dismissToast, showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import './FamilyPage.css'

const emptyMember = { name: '', nickname: '', relationship: 'child', school: '' }
const relationships = ['child', 'partner', 'parent', 'self', 'other']

function relationshipLabel(value) {
  return value ? value[0].toUpperCase() + value.slice(1) : 'Relationship not specified'
}

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function getFamilyErrorMessage(error, fallback) {
  if (error.status === 401) return 'Your session has ended. Sign in again and retry.'
  if (error.status === 403) return 'You do not have permission to make this household change. Contact the household owner.'
  if (error.status === 429) return 'Too many requests. Wait a moment and try again.'
  if (error.status === 400 && error.details && typeof error.details === 'object') {
    const details = Object.values(error.details).filter((value) => typeof value === 'string').join(' ')
    if (details) return details
  }
  if (error.status === 400) return 'Check the information and try again.'
  return fallback
}

async function fetchFamilyData() {
  const household = await getMyHousehold()
  const family = await listFamilyMembers()
  return { household, family }
}

export default function FamilyPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { account } = useOutletContext() || {}
  const invitationToken = new URLSearchParams(location.hash.replace(/^#/, '')).get('token') || ''
  const [household, setHousehold] = useState(null)
  const [family, setFamily] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(emptyMember)
  const [householdDraft, setHouseholdDraft] = useState({ name: '', cityProvince: '', postalCode: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirmation, setConfirmation] = useState(null)
  const [householdRole, setHouseholdRole] = useState(null)
  const [authenticatedEmail, setAuthenticatedEmail] = useState('')
  const [invitationStatus, setInvitationStatus] = useState(null)
  const [invitationLoading, setInvitationLoading] = useState(true)
  const [invitationEmail, setInvitationEmail] = useState('')
  const [invitationBusy, setInvitationBusy] = useState(false)
  const [invitationError, setInvitationError] = useState('')
  const [clearedHistoryIds, setClearedHistoryIds] = useState(() => new Set())
  const [historyClearNotice, setHistoryClearNotice] = useState('')
  const [acceptanceError, setAcceptanceError] = useState('')
  const [acceptanceCode, setAcceptanceCode] = useState('')
  const [acceptanceBusy, setAcceptanceBusy] = useState(false)
  const sharingRequestId = useRef(0)
  const invitations = invitationStatus?.invitations ?? []
  const pendingInvitations = getPendingInvitations(invitations)
  const inconsistentPendingInvitations = pendingInvitations.filter((invitation) => isPendingInvitationForRemovedCoParent(invitation, invitationStatus?.coParent))
  const completedInvitations = invitations.filter((invitation) => invitation.status !== 'pending')
  const unclearedCompletedInvitations = completedInvitations.filter((invitation) => !clearedHistoryIds.has(invitation.id))
  const visibleInvitations = getVisibleInvitationHistory(invitations, clearedHistoryIds)

  function clearCompletedInvitationHistory() {
    setClearedHistoryIds((current) => new Set([...current, ...unclearedCompletedInvitations.map((invitation) => invitation.id)]))
    setHistoryClearNotice('Completed invitation history was cleared from this view only. The saved records have not been deleted.')
  }

  const loadHouseholdSharing = useCallback(async () => {
    const requestId = ++sharingRequestId.current
    setInvitationLoading(true)
    setInvitationError('')
    setInvitationStatus(null)
    setAuthenticatedEmail('')
    try {
      const dashboard = await getDashboardData()
      if (requestId !== sharingRequestId.current) return
      setAuthenticatedEmail(dashboard.account?.email || '')
      const role = dashboard.household?.role || null
      setHouseholdRole(role)
      if (role !== 'owner') {
        return
      }
      const status = await getHouseholdInvitationStatus()
      if (requestId === sharingRequestId.current) setInvitationStatus(status)
    } catch (requestError) {
      if (requestId === sharingRequestId.current) {
        setInvitationError(getFamilyErrorMessage(requestError, 'Co-parent invitation details could not load. Refresh the page and try again.'))
        if (requestError.status === 401) setHouseholdRole(null)
      }
    } finally {
      if (requestId === sharingRequestId.current) setInvitationLoading(false)
    }
  }, [])

  async function loadFamily() {
    try {
      const data = await fetchFamilyData()
      setHousehold(data.household)
      setFamily(data.family)
      setError('')
    } catch (requestError) {
      if (requestError.status === 404 && requestError.code === 'HOUSEHOLD_NOT_FOUND') {
        setHousehold(null)
        setFamily([])
      } else {
        const message = getFamilyErrorMessage(requestError, 'Your household could not load. Check your connection and try again.')
        setError(message)
        showError('Household Could Not Be Loaded', message, { id: 'family-initial-load-error' })
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchFamilyData().then((data) => {
      if (active) {
        setHousehold(data.household)
        setFamily(data.family)
      }
    }).catch((requestError) => {
      if (!active) return
      if (requestError.status === 404 && requestError.code === 'HOUSEHOLD_NOT_FOUND') {
        setHousehold(null)
        setFamily([])
      } else {
        const message = getFamilyErrorMessage(requestError, 'Your household could not load. Check your connection and try again.')
        setError(message)
        showError('Household Could Not Be Loaded', message, { id: 'family-initial-load-error' })
      }
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (active) return loadHouseholdSharing()
      return undefined
    })
    return () => {
      active = false
      sharingRequestId.current += 1
    }
  }, [loadHouseholdSharing])

  async function beginEdit(member) {
    setBusy(true)
    setError('')
    setNotice('')
    const toastId = showLoading('Loading family member…', 'Retrieving the latest saved details.')
    try {
      const current = await getFamilyMember(member.id)
      setEditingId(current.id)
      setDraft({
        name: current.name,
        nickname: current.nickname || '',
        relationship: current.relationship || 'other',
        school: current.school || '',
      })
      setFormOpen(true)
      dismissToast(toastId)
    } catch (requestError) {
      const message = getFamilyErrorMessage(requestError, 'Family member details could not load. Refresh the page and try again.')
      setError(message)
      updateToast(toastId, 'error', 'Family Member Details Could Not Be Loaded', message)
    } finally {
      setBusy(false)
    }
  }

  function saveMember(event) {
    event.preventDefault()
    setConfirmation({ kind: editingId ? 'update' : 'create', name: draft.name.trim() })
  }

  async function persistMember() {
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading(editingId ? 'Updating family member…' : 'Adding family member…', 'Saving changes to your household.')
    const input = {
      name: draft.name.trim(),
      nickname: draft.nickname.trim(),
      relationship: draft.relationship,
      school: draft.school.trim(),
    }
    try {
      if (editingId) {
        await updateFamilyMember(editingId, input)
        setNotice('Family member updated.')
        updateToast(toastId, 'success', 'Family Member Updated', `${input.name} was updated.`)
      } else {
        await createFamilyMember(input)
        setNotice('Family member added.')
        updateToast(toastId, 'success', 'Family Member Added', `${input.name} was added to your household.`)
      }
      setDraft(emptyMember)
      setEditingId(null)
      setFormOpen(false)
      await loadFamily()
    } catch (requestError) {
      const message = getFamilyErrorMessage(requestError, editingId
        ? 'Family member details could not be saved. Please try again.'
        : 'Family member could not be added. Please try again.')
      setError(message)
      updateToast(toastId, 'error', editingId ? 'Family Member Update Failed' : 'Family Member Add Failed', message)
    } finally {
      setBusy(false)
    }
  }

  function requestRemoveMember(member) {
    setConfirmation({ kind: 'delete', member })
  }

  async function removeMember(member) {
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading('Removing family member…', 'Updating your household.')
    try {
      await deleteFamilyMember(member.id)
      setNotice(`${member.name} was removed from your family.`)
      updateToast(toastId, 'success', 'Family Member Removed', `${member.name} was removed from your household.`)
      await loadFamily()
    } catch (requestError) {
      const message = getFamilyErrorMessage(requestError, 'Family member could not be removed. Please try again.')
      setError(message)
      updateToast(toastId, 'error', 'Family Member Could Not Be Removed', message)
    } finally {
      setBusy(false)
    }
  }

  async function confirmPendingAction() {
    if (!confirmation) return
    if (confirmation.kind === 'update' || confirmation.kind === 'create') {
      await persistMember()
    } else if (confirmation.kind === 'delete') {
      await removeMember(confirmation.member)
    } else if (confirmation.kind === 'cancel-invitation') {
      await cancelInvitation(confirmation.invitation)
    } else if (confirmation.kind === 'remove-coparent') {
      await disconnectCoParent()
    }
  }

  async function sendInvitation(event) {
    event.preventDefault()
    if (invitationBusy || invitationLoading) return
    const email = invitationEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      setInvitationError('Enter a valid email address (maximum 254 characters).')
      return
    }
    setInvitationError('')
    setInvitationBusy(true)
    const toastId = showLoading('Sending invitation…', 'Creating a secure household invitation.')
    try {
      const result = await createHouseholdInvitationUnlessSelf(
        email,
        account?.email || authenticatedEmail,
        createHouseholdInvitation,
      )
      if (result.status === 'self-invitation') {
        setInvitationError(SELF_INVITATION_MESSAGE)
        updateToast(toastId, 'error', 'Invitation Could Not Be Sent', SELF_INVITATION_MESSAGE)
        return
      }
      const invitation = result.invitation
      setInvitationEmail('')
      updateToast(toastId, 'success', 'Invitation Sent', `An invitation was sent to ${invitation.email}.`)
      await loadHouseholdSharing()
    } catch (requestError) {
      const message = requestError.code === 'SELF_INVITATION_NOT_ALLOWED'
        ? SELF_INVITATION_MESSAGE
        : requestError.status === 503
        ? 'The invitation could not be emailed. Check that invitation email delivery is configured.'
        : requestError.code === 'HOUSEHOLD_INVITATION_CONFLICT'
          ? 'There is already an active invitation or co-parent connection for this household. Cancel the pending invitation below or remove the current co-parent before trying again.'
          : getFamilyErrorMessage(requestError, 'The invitation could not be sent. Check the email address and try again.')
      if (requestError.code === 'HOUSEHOLD_INVITATION_CONFLICT') await loadHouseholdSharing()
      setInvitationError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Sent', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  async function cancelInvitation(invitation) {
    if (invitationBusy) return
    setInvitationError('')
    setInvitationBusy(true)
    const toastId = showLoading('Cancelling invitation…', 'Updating household access.')
    try {
      await cancelHouseholdInvitation(invitation.id)
      updateToast(toastId, 'success', 'Invitation Cancelled', `The invitation to ${invitation.email} was cancelled.`)
      await loadHouseholdSharing()
    } catch (requestError) {
      const message = requestError.status === 409
        ? 'This invitation is no longer active. Invitation history has been refreshed; contact support if its status still looks incorrect.'
        : getFamilyErrorMessage(requestError, 'The invitation could not be cancelled. Refresh the invitation list and try again.')
      if (requestError.status === 409) await loadHouseholdSharing()
      setInvitationError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Cancelled', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  async function disconnectCoParent() {
    setInvitationError('')
    setInvitationBusy(true)
    const toastId = showLoading('Removing co-parent…', 'Updating household access.')
    try {
      await removeHouseholdCoParent()
      updateToast(toastId, 'success', 'Co-parent Removed', 'Household access was removed.')
      await Promise.all([loadFamily(), loadHouseholdSharing()])
    } catch (requestError) {
      const message = getFamilyErrorMessage(requestError, 'Co-parent access could not be removed. Please try again.')
      setInvitationError(message)
      updateToast(toastId, 'error', 'Co-parent Could Not Be Removed', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  async function acceptInvitation(event) {
    event.preventDefault()
    setAcceptanceError('')
    setAcceptanceCode('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(invitationToken)) {
      setAcceptanceError('This invitation link is incomplete. Ask the person who invited you to send it again.')
      return
    }
    setAcceptanceBusy(true)
    const toastId = showLoading('Accepting invitation…', 'Verifying the invitation for your account.')
    try {
      await acceptHouseholdInvitation(invitationToken)
      updateToast(toastId, 'success', 'Invitation Accepted', 'You joined the household.')
      navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true })
      await loadFamily()
      await loadHouseholdSharing()
    } catch (requestError) {
      setAcceptanceCode(requestError.code || '')
      const message = requestError.code === 'EMAIL_NOT_VERIFIED'
        ? 'Verify your ParentSOS email address before accepting this invitation.'
        : requestError.code === 'INVITATION_EMAIL_MISMATCH'
          ? 'This invitation was sent to a different email. Sign in with the invited account and open the invitation link again.'
          : requestError.code === 'INVALID_INVITATION_TOKEN'
            ? 'This invitation is invalid, expired, cancelled, or already used.'
            : requestError.code === 'HOUSEHOLD_MEMBERSHIP_CONFLICT'
              ? 'This account or household already has another household membership.'
              : getFamilyErrorMessage(requestError, 'The invitation could not be accepted. Try again or ask the owner to send a new one.')
      setAcceptanceError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Accepted', message)
    } finally {
      setAcceptanceBusy(false)
    }
  }

  async function saveHousehold(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading('Creating household…', 'Saving your household details.')
    try {
      const created = await createHousehold({
        name: householdDraft.name.trim(),
        cityProvince: householdDraft.cityProvince.trim(),
        postalCode: householdDraft.postalCode.trim(),
      })
      setHousehold(created)
      setNotice('Your household has been created.')
      updateToast(toastId, 'success', 'Household Created', 'Your household has been created.')
      await loadFamily()
      await loadHouseholdSharing()
    } catch (requestError) {
      const message = getFamilyErrorMessage(requestError, 'Your household could not be created. Please try again.')
      setError(message)
      updateToast(toastId, 'error', 'Household Creation Failed', message)
    } finally {
      setBusy(false)
    }
  }

  return <div className="parent-subpage">
    <div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR HOUSEHOLD</p><h1>Family</h1><p>Keep the people in your family space up to date.</p></div><span className="sample-pill">SAVED TO YOUR ACCOUNT</span></div>
    {invitationToken && <section className="parent-panel invitation-accept-panel" aria-labelledby="accept-household-invitation-title">
      <div className="preference-section-heading"><span className="preference-icon"><Mail size={18} /></span><div><h2 id="accept-household-invitation-title">Household invitation</h2><p>Review and accept this one-time invitation for your signed-in account.</p></div></div>
      <p>Acceptance requires a verified ParentSOS email address that matches the invited address. If the account does not match, sign in using the invited account and reopen the email link.</p>
      {acceptanceError && <p className="parent-form-message is-error" role="alert">{acceptanceError}</p>}
      {acceptanceCode === 'EMAIL_NOT_VERIFIED' && <Link className="text-button" to={`/verify-email${account?.email ? `?email=${encodeURIComponent(account.email)}` : ''}`}>Open email verification</Link>}
      {acceptanceCode === 'INVITATION_EMAIL_MISMATCH' && <Link className="text-button" to="/login">Go to sign in</Link>}
      <form className="household-setup-form" onSubmit={acceptInvitation}>
        <button className="button small-parent-button" type="submit" disabled={acceptanceBusy}>{acceptanceBusy ? 'Checking invitation…' : 'Accept invitation'}</button>
      </form>
    </section>}
    <div className="parent-page-grid family-page-grid">
      <section className="parent-panel family-members-panel">
        <div className="parent-panel-heading compact-heading"><div><p className="parent-eyebrow">FAMILY MEMBERS</p><h2>Your family</h2></div><button className="button small-parent-button" type="button" disabled={!household || loading || busy} onClick={() => { setFormOpen((value) => !value); setEditingId(null); setDraft(emptyMember); setError('') }}><Plus size={15} /> Add member</button></div>
        <p className="family-privacy-note"><UsersRound size={16} /> Only add the information you need to organize family life. Only members of your household can access this information.</p>
        {!household && !loading && <p className="parent-inline-notice" role="status">Create your household first to start adding family members.</p>}
        {formOpen && household && <form className="inline-member-form" onSubmit={saveMember}>
          <div className="inline-form-heading"><b>{editingId ? 'Edit family member' : 'Add a family member'}</b><button type="button" aria-label="Close form" onClick={() => { setFormOpen(false); setEditingId(null) }}><X size={16} /></button></div>
          <label>Name<input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Olivia Chen" required /></label>
          <label>Nickname (optional)<input value={draft.nickname} onChange={(event) => setDraft((current) => ({ ...current, nickname: event.target.value }))} /></label>
          <label>Relationship<select value={draft.relationship} onChange={(event) => setDraft((current) => ({ ...current, relationship: event.target.value }))}>{relationships.map((relationship) => <option key={relationship} value={relationship}>{relationshipLabel(relationship)}</option>)}</select></label>
          <label>School (optional)<input value={draft.school} onChange={(event) => setDraft((current) => ({ ...current, school: event.target.value }))} /></label>
          <button className="button small-parent-button" type="submit" disabled={busy}><Check size={15} /> {busy ? 'Saving…' : 'Save member'}</button>
        </form>}
        {loading ? <p className="parent-inline-notice" role="status">Loading household and family members…</p> : household && family.length === 0 ? <p className="parent-inline-notice" role="status">No family members have been added yet.</p> : null}
        {household && family.length > 0 && <div className="family-member-list">{family.map((member, index) => <article className="family-member-row" key={member.id}>
          <span className={`family-member-avatar member-tone-${index % 3}`}>{initials(member.name)}</span>
          <div><b>{member.name}</b><small>{relationshipLabel(member.relationship)}{member.nickname ? ` · ${member.nickname}` : ''}{member.school ? ` · ${member.school}` : ''}</small></div>
          <div className="family-member-actions"><button type="button" aria-label={`Edit ${member.name}`} disabled={busy} onClick={() => beginEdit(member)}><Pencil size={15} /></button><button type="button" aria-label={`Remove ${member.name}`} disabled={busy} onClick={() => requestRemoveMember(member)}><Trash2 size={15} /></button></div>
        </article>)}</div>}
        <p className="demo-footnote">Names and optional details are stored with your household account.</p>
      </section>

      <section className="parent-panel invite-panel">
        <span className="invite-icon"><Home size={19} /></span>
        <p className="parent-eyebrow">HOUSEHOLD SETUP</p>
        {household ? <><h2>{household.name || 'Your household'}</h2><p>Your household details are private to your account.</p><div className="household-detail"><b>City / Province</b><span>{household.cityProvince || 'Not provided'}</span></div><div className="household-detail"><b>Postal code</b><span>{household.postalCode || 'Not provided'}</span></div>
          {householdRole === 'owner' && <div className="household-sharing-section">
            <div className="household-sharing-heading"><h3>Co-parent access</h3><small>Invitation links expire after seven days.</small></div>
            {invitationLoading && <p className="parent-inline-notice" role="status">Loading invitation status…</p>}
            {invitationError && <p className="parent-form-message is-error" role="alert">{invitationError}</p>}
            {invitationStatus?.coParent?.status === 'accepted' && <div className="coparent-summary">
              <div><b>{invitationStatus.coParent.user ? `${invitationStatus.coParent.user.firstName} ${invitationStatus.coParent.user.lastName}`.trim() : 'Co-parent account'}</b><small>{invitationStatus.coParent.user?.email || 'Account details unavailable'} · {invitationStatus.coParent.status}</small><small>Accepted {formatDate(invitationStatus.coParent.acceptedAt)}{invitationStatus.coParent.removedAt ? ` · Removed ${formatDate(invitationStatus.coParent.removedAt)}` : ''}</small></div>
              <button className="account-action" type="button" disabled={invitationBusy} onClick={() => setConfirmation({ kind: 'remove-coparent' })}>Remove co-parent</button>
            </div>}
            {invitationStatus?.coParent?.status === 'removed' && <p className="parent-inline-notice" role="status">No co-parent is currently connected.</p>}
            {invitationStatus?.coParent?.status === 'accepted'
              ? <p className="parent-inline-notice" role="status">A co-parent is connected. Remove that household access before inviting a replacement.</p>
              : <>
                {pendingInvitations.length > 0 && <p className="parent-inline-notice" role="status">One invitation can be active at a time. Cancel the current invitation below before sending another.</p>}
                {inconsistentPendingInvitations.length > 0 && <p className="parent-inline-notice" role="status">An older invitation for this removed parent is still listed as pending. Cancel it below before sending a new invitation.</p>}
                <form className="household-invitation-form" onSubmit={sendInvitation}>
                  <label htmlFor="coparent-email">Invite another parent by email</label>
                  <div className="invite-input-row"><input id="coparent-email" type="email" value={invitationEmail} onChange={(event) => { setInvitationEmail(event.target.value); setInvitationError('') }} placeholder="name@example.ca" maxLength={254} required disabled={invitationBusy || invitationLoading} /><button className="button small-parent-button" type="submit" disabled={invitationBusy || invitationLoading}>{invitationBusy ? 'Sending…' : 'Invite parent'}</button></div>
                </form>
              </>}
            <details className="household-invitation-history" open={pendingInvitations.length > 0}>
              <summary className="household-invitation-history-summary">
                <span>Invitation history</span>
                <span className="household-invitation-history-count">{visibleInvitations.length}</span>
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <div className="household-invitation-history-content">
              {unclearedCompletedInvitations.length > 0 && <div className="household-invitation-history-toolbar">
                <button className="account-action" type="button" onClick={clearCompletedInvitationHistory} disabled={invitationLoading}>Clear</button>
              </div>}
              {historyClearNotice && <p className="parent-inline-notice" role="status">{historyClearNotice}</p>}
              {invitationLoading && <p className="dashboard-empty-copy" role="status">Refreshing invitation status…</p>}
              {!invitationLoading && invitations.length === 0 && <p className="dashboard-empty-copy">No invitations yet.</p>}
              {!invitationLoading && invitations.length > 0 && visibleInvitations.length === 0 && <p className="dashboard-empty-copy">Completed history is cleared from this view.</p>}
              {visibleInvitations.map((invitation) => {
                const statusLabel = isPendingInvitationForRemovedCoParent(invitation, invitationStatus?.coParent)
                  ? 'needs review'
                  : invitation.status.replaceAll('_', ' ')
                return <div className="household-invitation-row" key={invitation.id}>
                <div><b>{invitation.email}</b><small><span className={`invitation-status invitation-${invitation.status}`}>{statusLabel}</span> · Sent {formatDate(invitation.createdAt)} · Expires {formatDate(invitation.expiresAt)}</small></div>
                {invitation.status === 'pending' && <button className="account-action" type="button" disabled={invitationBusy} onClick={() => setConfirmation({ kind: 'cancel-invitation', invitation })}>Cancel</button>}
              </div>})}
              </div>
            </details>
          </div>}
          {householdRole === 'coparent' && <div className="parent-inline-notice" role="status">You have shared household access. Only the household owner can manage invitations and co-parent access.</div>}
          {!householdRole && invitationLoading && <p className="parent-inline-notice" role="status">Checking household permissions…</p>}
        </> : invitationToken ? <>
          <h2>Accept the invitation first</h2><p>Once you join this household, its details and family members will appear here.</p>
        </> : <>
          <h2>Create your household</h2><p>Your account can have one household. You can add family members after it is created.</p>
          <form className="household-setup-form" onSubmit={saveHousehold}>
            <label>Household name<input value={householdDraft.name} onChange={(event) => setHouseholdDraft((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Chen Household" required /></label>
            <label>City / Province (optional)<input value={householdDraft.cityProvince} onChange={(event) => setHouseholdDraft((current) => ({ ...current, cityProvince: event.target.value }))} /></label>
            <label>Postal code (optional)<input value={householdDraft.postalCode} onChange={(event) => setHouseholdDraft((current) => ({ ...current, postalCode: event.target.value }))} /></label>
            <button className="button small-parent-button" type="submit" disabled={busy || loading}>{busy ? 'Creating…' : 'Create household'}</button>
          </form>
        </>}
      </section>
    </div>
    {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
    {notice && <p className="parent-inline-notice" role="status">{notice}</p>}
    <ConfirmDialog
      className="parent-glass-dialog"
      open={Boolean(confirmation)}
      onOpenChange={(open) => { if (!open) setConfirmation(null) }}
      secondaryAction={confirmation?.kind === 'delete'
        ? createFamilyMemberTransferAction((message) => {
          setError('')
          setNotice(message)
        })
        : undefined}
      eyebrow={confirmation?.kind === 'delete' ? 'Remove family member' : confirmation?.kind === 'create' ? 'Add family member' : confirmation?.kind === 'cancel-invitation' ? 'Cancel invitation' : confirmation?.kind === 'remove-coparent' ? 'Remove co-parent' : 'Update family member'}
      title={confirmation?.kind === 'delete' ? `Delete ${confirmation.member.name} from your family?` : confirmation?.kind === 'create' ? `Add ${confirmation?.name || 'this member'} to your family?` : confirmation?.kind === 'cancel-invitation' ? `Cancel the invitation to ${confirmation.invitation.email}?` : confirmation?.kind === 'remove-coparent' ? 'Remove this co-parent from the household?' : `Save changes to ${confirmation?.name || 'this member'}'s details?`}
      description={confirmation?.kind === 'delete'
        ? 'This action will permanently remove this family member from your household. This cannot be undone.'
        : confirmation?.kind === 'create'
          ? "You're about to add this person to your household. Do you want to continue?"
          : confirmation?.kind === 'cancel-invitation'
            ? 'The pending invitation will no longer be usable.'
            : confirmation?.kind === 'remove-coparent'
              ? 'This person will lose access to the shared household and its family members.'
              : "You're about to update this family member's information. Do you want to continue?"}
      confirmText={confirmation?.kind === 'delete' ? 'Delete member' : confirmation?.kind === 'create' ? 'Add member' : confirmation?.kind === 'cancel-invitation' ? 'Cancel invitation' : confirmation?.kind === 'remove-coparent' ? 'Remove co-parent' : 'Save changes'}
      cancelText={confirmation?.kind === 'delete' ? 'Keep member' : 'Cancel'}
      variant={confirmation?.kind === 'delete' || confirmation?.kind === 'cancel-invitation' || confirmation?.kind === 'remove-coparent' ? 'destructive' : 'default'}
      onConfirm={confirmPendingAction}
      isLoading={busy || invitationBusy}
    />
  </div>
}
