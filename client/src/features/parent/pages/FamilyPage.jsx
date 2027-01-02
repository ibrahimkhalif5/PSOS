// My Family
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { House, Mail, MapPin, Pencil } from 'lucide-react'
import { createHousehold, getMyHousehold } from '../services/householdService'
import {
  createFamilyMember,
  deleteFamilyMember,
  getFamilyMember,
  listFamilyMembers,
  updateFamilyMember,
} from '../services/familyMemberService'
import { getDashboardData } from '../services/dashboardService'
import {
  acceptHouseholdInvitation,
  cancelHouseholdInvitation,
  createHouseholdInvitation,
  getHouseholdInvitationStatus,
  removeHouseholdCoParent,
} from '../services/invitationService'
import {
  getPendingInvitations,
  getVisibleInvitationHistory,
  isPendingInvitationForRemovedCoParent,
} from '../services/invitationPresentation'
import {
  createHouseholdInvitationUnlessSelf,
  SELF_INVITATION_MESSAGE,
} from '../services/householdInvitationValidation'
import { FamilyDetailsDialog, MergeDialog } from '../components/FamilyDialogs'
import { FamilyParents } from '../components/FamilyParents'
import { FamilyPeople, FamilySuggestionExample } from '../components/FamilyPeople'
import { createFamilyMemberTransferAction } from './familyMemberRemovalCopy'
import {
  dismissToast,
  showError,
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import './FamilyPage.css'

const emptyMember = { name: '', nickname: '', relationship: 'child', school: '' }

function getFamilyErrorMessage(error, fallback) {
  if (error.status === 401) return 'Your session has ended. Sign in again and retry.'
  if (error.status === 403) return 'Only the primary parent can make this change.'
  if (error.status === 429) return 'Too many requests. Wait a moment and try again.'
  if (error.status === 400 && error.details && typeof error.details === 'object') {
    const details = Object.values(error.details)
      .filter((value) => typeof value === 'string')
      .join(' ')
    if (details) return details
  }
  if (error.status === 400) return 'Check the information and try again.'
  return fallback
}

// Get family data
async function fetchFamilyData() {
  const household = await getMyHousehold()
  const family = await listFamilyMembers()
  return { household, family }
}

export default function FamilyPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { account } = useOutletContext() || {}
  const invitationToken =
    new URLSearchParams(location.hash.replace(/^#/, '')).get('token') || ''
  const [household, setHousehold] = useState(null)
  const [family, setFamily] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState(emptyMember)
  const [householdDraft, setHouseholdDraft] = useState({
    name: '',
    cityProvince: '',
    postalCode: '',
  })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [mergingMember, setMergingMember] = useState(null)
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
  const inconsistentPendingInvitations = pendingInvitations.filter((invitation) =>
    isPendingInvitationForRemovedCoParent(invitation, invitationStatus?.coParent),
  )
  const completedInvitations = invitations.filter(
    (invitation) => invitation.status !== 'pending',
  )
  const unclearedCompletedInvitations = completedInvitations.filter(
    (invitation) => !clearedHistoryIds.has(invitation.id),
  )
  const visibleInvitations = getVisibleInvitationHistory(invitations, clearedHistoryIds)

  function clearCompletedInvitationHistory() {
    setClearedHistoryIds(
      (current) =>
        new Set([
          ...current,
          ...unclearedCompletedInvitations.map((invitation) => invitation.id),
        ]),
    )
    setHistoryClearNotice(
      'Old invitations are hidden on this page for now. They aren’t deleted.',
    )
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
        setInvitationError(
          getFamilyErrorMessage(
            requestError,
            'Your invitations could not load. Refresh the page and try again.',
          ),
        )
        if (requestError.status === 401) setHouseholdRole(null)
      }
    } finally {
      if (requestId === sharingRequestId.current) setInvitationLoading(false)
    }
  }, [])

  // Load family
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
        const message = getFamilyErrorMessage(
          requestError,
          'Your family could not load. Check your connection and try again.',
        )
        setError(message)
        showError('Family Could Not Be Loaded', message, {
          id: 'family-initial-load-error',
        })
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    fetchFamilyData()
      .then((data) => {
        if (active) {
          setHousehold(data.household)
          setFamily(data.family)
        }
      })
      .catch((requestError) => {
        if (!active) return
        if (requestError.status === 404 && requestError.code === 'HOUSEHOLD_NOT_FOUND') {
          setHousehold(null)
          setFamily([])
        } else {
          const message = getFamilyErrorMessage(
            requestError,
            'Your family could not load. Check your connection and try again.',
          )
          setError(message)
          showError('Family Could Not Be Loaded', message, {
            id: 'family-initial-load-error',
          })
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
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

  // Edit member
  async function beginEdit(member) {
    setBusy(true)
    setError('')
    setNotice('')
    const toastId = showLoading(
      'Loading family member…',
      'Retrieving the latest saved details.',
    )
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
      const message = getFamilyErrorMessage(
        requestError,
        'Family member details could not load. Refresh the page and try again.',
      )
      setError(message)
      updateToast(toastId, 'error', 'Family Member Details Could Not Be Loaded', message)
    } finally {
      setBusy(false)
    }
  }

  // Check member form
  function saveMember(event) {
    event.preventDefault()
    setConfirmation({ kind: editingId ? 'update' : 'create', name: draft.name.trim() })
  }

  // Save member
  async function persistMember() {
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading(
      editingId ? 'Updating family member…' : 'Adding family member…',
      'Saving your changes.',
    )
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
        updateToast(
          toastId,
          'success',
          'Family Member Updated',
          `${input.name} was updated.`,
        )
      } else {
        await createFamilyMember(input)
        setNotice('Family member added.')
        updateToast(
          toastId,
          'success',
          'Family Member Added',
          `${input.name} was added to your family.`,
        )
      }
      setDraft(emptyMember)
      setEditingId(null)
      setFormOpen(false)
      await loadFamily()
    } catch (requestError) {
      const message = getFamilyErrorMessage(
        requestError,
        editingId
          ? 'Family member details could not be saved. Please try again.'
          : 'Family member could not be added. Please try again.',
      )
      setError(message)
      updateToast(
        toastId,
        'error',
        editingId ? 'Family Member Update Failed' : 'Family Member Add Failed',
        message,
      )
    } finally {
      setBusy(false)
    }
  }

  // Ask before removing
  function requestRemoveMember(member) {
    setConfirmation({ kind: 'delete', member })
  }

  // Remove member
  async function removeMember(member) {
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading('Removing family member…', 'Updating your family.')
    try {
      await deleteFamilyMember(member.id)
      setNotice(`${member.name} was removed from your family.`)
      updateToast(
        toastId,
        'success',
        'Family Member Removed',
        `${member.name} was removed from your family.`,
      )
      await loadFamily()
    } catch (requestError) {
      const message = getFamilyErrorMessage(
        requestError,
        'Family member could not be removed. Please try again.',
      )
      setError(message)
      updateToast(toastId, 'error', 'Family Member Could Not Be Removed', message)
    } finally {
      setBusy(false)
    }
  }

  // Confirm the action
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

  // Invite co-parent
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
    const toastId = showLoading('Sending invitation…', 'Creating a secure invitation.')
    try {
      const result = await createHouseholdInvitationUnlessSelf(
        email,
        account?.email || authenticatedEmail,
        createHouseholdInvitation,
      )
      if (result.status === 'self-invitation') {
        setInvitationError(SELF_INVITATION_MESSAGE)
        updateToast(
          toastId,
          'error',
          'Invitation Could Not Be Sent',
          SELF_INVITATION_MESSAGE,
        )
        return
      }
      const invitation = result.invitation
      setInvitationEmail('')
      updateToast(
        toastId,
        'success',
        'Invitation Sent',
        `An invitation was sent to ${invitation.email}.`,
      )
      await loadHouseholdSharing()
    } catch (requestError) {
      const message =
        requestError.code === 'SELF_INVITATION_NOT_ALLOWED'
          ? SELF_INVITATION_MESSAGE
          : requestError.status === 503
            ? 'The invitation could not be emailed. Check that invitation email delivery is configured.'
            : requestError.code === 'HOUSEHOLD_INVITATION_CONFLICT'
              ? 'There is already an invitation waiting or another parent connected. Cancel the invitation or remove that parent, then try again.'
              : getFamilyErrorMessage(
                  requestError,
                  'The invitation could not be sent. Check the email address and try again.',
                )
      if (requestError.code === 'HOUSEHOLD_INVITATION_CONFLICT')
        await loadHouseholdSharing()
      setInvitationError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Sent', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  // Cancel invitation
  async function cancelInvitation(invitation) {
    if (invitationBusy) return
    setInvitationError('')
    setInvitationBusy(true)
    const toastId = showLoading(
      'Cancelling invitation…',
      'Updating who can see your family.',
    )
    try {
      await cancelHouseholdInvitation(invitation.id)
      updateToast(
        toastId,
        'success',
        'Invitation Cancelled',
        `The invitation to ${invitation.email} was cancelled.`,
      )
      await loadHouseholdSharing()
    } catch (requestError) {
      const message =
        requestError.status === 409
          ? 'This invitation is no longer active. Invitation history has been refreshed; contact support if its status still looks incorrect.'
          : getFamilyErrorMessage(
              requestError,
              'The invitation could not be cancelled. Refresh the invitation list and try again.',
            )
      if (requestError.status === 409) await loadHouseholdSharing()
      setInvitationError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Cancelled', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  // Remove co-parent
  async function disconnectCoParent() {
    setInvitationError('')
    setInvitationBusy(true)
    const toastId = showLoading('Removing parent…', 'Updating who can see your family.')
    try {
      await removeHouseholdCoParent()
      updateToast(
        toastId,
        'success',
        'Parent Removed',
        'They can no longer see this family.',
      )
      await Promise.all([loadFamily(), loadHouseholdSharing()])
    } catch (requestError) {
      const message = getFamilyErrorMessage(
        requestError,
        'This parent could not be removed. Please try again.',
      )
      setInvitationError(message)
      updateToast(toastId, 'error', 'Parent Could Not Be Removed', message)
    } finally {
      setInvitationBusy(false)
    }
  }

  // Accept invitation
  async function acceptInvitation(event) {
    event.preventDefault()
    setAcceptanceError('')
    setAcceptanceCode('')
    if (!/^[A-Za-z0-9_-]{43}$/.test(invitationToken)) {
      setAcceptanceError(
        'This invitation link is incomplete. Ask the person who invited you to send it again.',
      )
      return
    }
    setAcceptanceBusy(true)
    const toastId = showLoading(
      'Accepting invitation…',
      'Verifying the invitation for your account.',
    )
    try {
      await acceptHouseholdInvitation(invitationToken)
      updateToast(toastId, 'success', 'Invitation Accepted', 'You joined the family.')
      navigate(
        { pathname: location.pathname, search: location.search, hash: '' },
        { replace: true },
      )
      await loadFamily()
      await loadHouseholdSharing()
    } catch (requestError) {
      setAcceptanceCode(requestError.code || '')
      const message =
        requestError.code === 'EMAIL_NOT_VERIFIED'
          ? 'Verify your ParentsOS email address before accepting this invitation.'
          : requestError.code === 'INVITATION_EMAIL_MISMATCH'
            ? 'This invitation was sent to a different email. Sign in with the invited account and open the invitation link again.'
            : requestError.code === 'INVALID_INVITATION_TOKEN'
              ? 'This invitation is invalid, expired, cancelled, or already used.'
              : requestError.code === 'HOUSEHOLD_MEMBERSHIP_CONFLICT'
                ? 'You or this family are already connected to someone else.'
                : getFamilyErrorMessage(
                    requestError,
                    'The invitation could not be accepted. Try again or ask the owner to send a new one.',
                  )
      setAcceptanceError(message)
      updateToast(toastId, 'error', 'Invitation Could Not Be Accepted', message)
    } finally {
      setAcceptanceBusy(false)
    }
  }

  // Save family
  async function saveHousehold(event) {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    const toastId = showLoading('Creating your family…', 'Saving your family details.')
    try {
      const created = await createHousehold({
        name: householdDraft.name.trim(),
        cityProvince: householdDraft.cityProvince.trim(),
        postalCode: householdDraft.postalCode.trim(),
      })
      setHousehold(created)
      setNotice('Your family has been created.')
      updateToast(toastId, 'success', 'Family Created', 'Your family has been created.')
      await loadFamily()
      await loadHouseholdSharing()
    } catch (requestError) {
      const message = getFamilyErrorMessage(
        requestError,
        'Your family could not be created. Please try again.',
      )
      setError(message)
      updateToast(toastId, 'error', 'Family Could Not Be Created', message)
    } finally {
      setBusy(false)
    }
  }

  // Open member form
  function openForm() {
    setEditingId(null)
    setDraft(emptyMember)
    setError('')
    setFormOpen(true)
  }

  // Close member form
  function closeForm() {
    setFormOpen(false)
    setEditingId(null)
  }

  const accountName =
    [account?.firstName, account?.lastName].filter(Boolean).join(' ') ||
    account?.username ||
    'You'
  const historyRows = visibleInvitations.map((invitation) => ({
    invitation,
    label: isPendingInvitationForRemovedCoParent(invitation, invitationStatus?.coParent)
      ? 'needs review'
      : invitation.status.replaceAll('_', ' '),
  }))

  return (
    <div className="parent-subpage">
      <div className="parent-page-heading">
        <div>
          <h1>Family</h1>
          <p>Keep the people in your family space up to date.</p>
        </div>
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="parent-inline-notice" role="status">
          {notice}
        </p>
      )}
      {invitationToken && (
        <section
          className="fam-card fam-start"
          aria-labelledby="accept-household-invitation-title"
        >
          <div className="fam-person-top">
            <span className="fam-tile is-yellow" aria-hidden="true">
              <Mail size={22} />
            </span>
            <div>
              <h3 id="accept-household-invitation-title">
                You’re invited to join a family
              </h3>
              <p>Use the account with the email address that was invited.</p>
            </div>
          </div>
          {acceptanceError && (
            <p className="parent-form-message is-error" role="alert">
              {acceptanceError}
            </p>
          )}
          {acceptanceCode === 'EMAIL_NOT_VERIFIED' && (
            <Link
              className="text-button"
              to={`/verify-email${account?.email ? `?email=${encodeURIComponent(account.email)}` : ''}`}
            >
              Open email verification
            </Link>
          )}
          {acceptanceCode === 'INVITATION_EMAIL_MISMATCH' && (
            <Link className="text-button" to="/login">Go to sign in</Link>
          )}
          <form className="fam-form-buttons" onSubmit={acceptInvitation}>
            <button
              className="fam-button is-main"
              type="submit"
              disabled={acceptanceBusy}
            >
              {acceptanceBusy ? 'Checking invitation…' : 'Accept invitation'}
            </button>
          </form>
        </section>
      )}

      {household ? (
        <>
          {/* Family details */}
          <section className="fam-hero" aria-label="Family details">
            <span className="fam-hero-icon" aria-hidden="true">
              <House size={33} />
            </span>
            <div>
              <h2>{household.name || 'Your family'}</h2>
              <p>
                <MapPin size={17} aria-hidden="true" />
                {[household.cityProvince, household.postalCode]
                  .filter(Boolean)
                  .join(' · ') || 'No city added'}
              </p>
            </div>
            <button
              className="fam-button"
              type="button"
              onClick={() => setDetailsOpen(true)}
            >
              <Pencil size={17} aria-hidden="true" /> Edit details
            </button>
          </section>
          <FamilyPeople
            family={family}
            loading={loading}
            busy={busy}
            formOpen={formOpen}
            editingId={editingId}
            draft={draft}
            onDraft={setDraft}
            onAdd={openForm}
            onEdit={beginEdit}
            onMerge={setMergingMember}
            onRemove={requestRemoveMember}
            onSubmit={saveMember}
            onCloseForm={closeForm}
          />
          <FamilySuggestionExample />
          <FamilyParents
            accountName={accountName}
            role={householdRole}
            coParent={invitationStatus?.coParent}
            loading={invitationLoading}
            error={invitationError}
            busy={invitationBusy}
            invite={{
              email: invitationEmail,
              onEmail: (value) => {
                setInvitationEmail(value)
                setInvitationError('')
              },
              onSend: sendInvitation,
              pendingCount: pendingInvitations.length,
              needsReview: inconsistentPendingInvitations.length > 0,
            }}
            history={{
              rows: historyRows,
              open: pendingInvitations.length > 0,
              canClear: unclearedCompletedInvitations.length > 0,
              clearNotice: historyClearNotice,
              onClear: clearCompletedInvitationHistory,
              onCancel: (invitation) =>
                setConfirmation({ kind: 'cancel-invitation', invitation }),
            }}
            onRemoveParent={() => setConfirmation({ kind: 'remove-coparent' })}
          />
        </>
      ) : loading ? (
        <p className="parent-inline-notice" role="status">Loading your family…</p>
      ) : invitationToken || error ? null : (
        // Set up family
        <section className="fam-card fam-start" aria-labelledby="fam-start-title">
          <div className="fam-person-top">
            <span className="fam-tile" aria-hidden="true">
              <House size={22} />
            </span>
            <div>
              <h3 id="fam-start-title">Set up your family</h3>
              <p>You can add people after this.</p>
            </div>
          </div>
          <form onSubmit={saveHousehold}>
            <div className="fam-fields">
              <label className="is-wide">
                Family name (optional)
                <input
                  value={householdDraft.name}
                  onChange={(event) =>
                    setHouseholdDraft((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="e.g. The Rivera Family"
                />
              </label>
              <label>
                City / Province (optional)
                <input
                  value={householdDraft.cityProvince}
                  onChange={(event) =>
                    setHouseholdDraft((current) => ({
                      ...current,
                      cityProvince: event.target.value,
                    }))
                  }
                />
              </label>
              <label>
                Postal code (optional)
                <input
                  value={householdDraft.postalCode}
                  onChange={(event) =>
                    setHouseholdDraft((current) => ({
                      ...current,
                      postalCode: event.target.value,
                    }))
                  }
                />
              </label>
            </div>
            <div className="fam-form-buttons">
              <button className="fam-button is-main" type="submit" disabled={busy}>
                {busy ? 'Creating…' : 'Create my family'}
              </button>
            </div>
          </form>
        </section>
      )}
      {detailsOpen && household && (
        <FamilyDetailsDialog
          household={household}
          onClose={() => setDetailsOpen(false)}
        />
      )}
      {mergingMember && (
        <MergeDialog
          member={mergingMember}
          family={family}
          onClose={() => setMergingMember(null)}
        />
      )}
      <ConfirmDialog
        className="parent-glass-dialog"
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open) setConfirmation(null)
        }}
        secondaryAction={
          confirmation?.kind === 'delete'
            ? createFamilyMemberTransferAction((message) => {
                setError('')
                setNotice(message)
              })
            : undefined
        }
        eyebrow={
          confirmation?.kind === 'delete'
            ? 'Remove family member'
            : confirmation?.kind === 'create'
              ? 'Add family member'
              : confirmation?.kind === 'cancel-invitation'
                ? 'Cancel invitation'
                : confirmation?.kind === 'remove-coparent'
                  ? 'Remove parent'
                  : 'Update family member'
        }
        title={
          confirmation?.kind === 'delete'
            ? `Remove ${confirmation.member.name} from your family?`
            : confirmation?.kind === 'create'
              ? `Add ${confirmation?.name || 'this member'} to your family?`
              : confirmation?.kind === 'cancel-invitation'
                ? `Cancel the invitation to ${confirmation.invitation.email}?`
                : confirmation?.kind === 'remove-coparent'
                  ? 'Remove this parent from your family?'
                  : `Save changes to ${confirmation?.name || 'this member'}'s details?`
        }
        description={
          confirmation?.kind === 'delete'
            ? 'Their details will be deleted. This can’t be undone.'
            : confirmation?.kind === 'create'
              ? 'You can edit or remove them anytime.'
              : confirmation?.kind === 'cancel-invitation'
                ? 'The link in their email will stop working.'
                : confirmation?.kind === 'remove-coparent'
                  ? 'They will no longer be able to see or manage this family.'
                  : 'The new details will replace the old ones.'
        }
        confirmText={
          confirmation?.kind === 'delete'
            ? 'Remove'
            : confirmation?.kind === 'create'
              ? 'Add'
              : confirmation?.kind === 'cancel-invitation'
                ? 'Cancel invitation'
                : confirmation?.kind === 'remove-coparent'
                  ? 'Remove parent'
                  : 'Save changes'
        }
        cancelText={
          confirmation?.kind === 'delete'
            ? 'Keep'
            : confirmation?.kind === 'cancel-invitation'
              ? 'Keep invitation'
              : 'Cancel'
        }
        variant={
          confirmation?.kind === 'delete' ||
          confirmation?.kind === 'cancel-invitation' ||
          confirmation?.kind === 'remove-coparent'
            ? 'destructive'
            : 'default'
        }
        onConfirm={confirmPendingAction}
        isLoading={busy || invitationBusy}
      />
    </div>
  )
}
