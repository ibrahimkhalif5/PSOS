// Account settings
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import {
  AlertTriangle,
  ChevronRight,
  FileText,
  LockKeyhole,
  Scale,
  ShieldCheck,
  Trash2,
  UserRound,
  X,
} from 'lucide-react'
import {
  getAuthenticatedAccount,
  requestAccountDeletion,
  updateAccountProfile,
} from '../../auth/services/parentAuthService'
import { AccountDeletionInlineError } from '../components/AccountDeletionInlineError'
import { AccountDeletionOptions } from '../components/AccountDeletionOptions'
import { AccountDeletionPasswordField } from '../components/AccountDeletionPasswordField'
import { DeletionReasonDetails } from '../components/DeletionReasonDetails'
import { ChangePasswordCard } from '../components/ChangePasswordCard'
import { getDashboardData } from '../services/dashboardService'
import { getMyHousehold } from '../services/householdService'
import {
  getAccountDeletionReauthenticationNavigation,
  getAccountDeletionResumeState,
  hasRecentAuthentication,
  requiresGoogleAccountDeletionReauthentication,
  requiresCurrentPassword,
} from '../services/accountDeletionReauthentication'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import {
  showError,
  showLoading,
  showSuccess,
  updateToast,
} from '../../../components/ui/notifications/toastService'
import { accountDeletionErrorMessage } from './accountDeletionErrorMessage'
import { getAccountDeletionConfirmationCopy } from './accountDeletionConfirmationCopy'
import { getAccountDeletionSituation } from './accountDeletionSituation'
import { LegalPolicyTrigger } from '../../../components/legal/LegalPolicyDialog'
import {
  buildAccountDeletionRequest,
  getAccountDeletionCurrentPasswordError,
} from './accountDeletionForm'
import './AccountSettingsPage.css'

const deletionReasons = [
  ['not_using_service', 'I no longer use ParentsOS'],
  ['privacy_concerns', 'Privacy concerns'],
  ['technical_issues', 'Technical issues'],
  ['too_many_notifications', 'Too many notifications'],
  ['other', 'Other'],
]

export default function AccountSettingsPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { openLegalPolicy } = useOutletContext() || {}
  const accountManagementDialog = useRef(null)
  const resumedDeletion = useRef(
    getAccountDeletionResumeState(location.state?.resumeAccountDeletion),
  ).current
  const resumedDeletionHandled = useRef(false)
  const [recentAuthenticationAt] = useState(() =>
    Number.isSafeInteger(location.state?.recentAuthenticationAt)
      ? location.state.recentAuthenticationAt
      : undefined,
  )
  const [profile, setProfile] = useState(null)
  const [draft, setDraft] = useState({ firstName: '', lastName: '' })
  const [registrationMethod, setRegistrationMethod] = useState('')
  const [authMethodLoading, setAuthMethodLoading] = useState(true)
  const [authMethodError, setAuthMethodError] = useState('')
  const [profileError, setProfileError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [household, setHousehold] = useState(null)
  const deletionSituation = getAccountDeletionSituation(household)
  const [chosenScope, setChosenScope] = useState(() => resumedDeletion?.scope || null)
  const deletionChoice = chosenScope || deletionSituation.scope || 'account'
  // Both options can be picked, but only the allowed one can be sent.
  const deletionScope = deletionChoice === deletionSituation.scope ? deletionChoice : null
  const deletionConfirmationCopy = getAccountDeletionConfirmationCopy(deletionScope)
  const [deletionReason, setDeletionReason] = useState(
    () => resumedDeletion?.reason || '',
  )
  const [reasonDetails, setReasonDetails] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [deletionConfirmed, setDeletionConfirmed] = useState(
    () => resumedDeletion?.deletionConfirmed || false,
  )
  const [deletionError, setDeletionError] = useState('')
  const [deletionErrorCode, setDeletionErrorCode] = useState('')
  const [deletionHousehold, setDeletionHousehold] = useState(null)
  const [deletionResumeNotice, setDeletionResumeNotice] = useState('')
  const [deletionReviewOpen, setDeletionReviewOpen] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [accountManagementOpen, setAccountManagementOpen] = useState(false)

  useEffect(() => {
    const dialog = accountManagementDialog.current
    if (!dialog) return
    if (accountManagementOpen && !dialog.open) dialog.showModal()
    if (!accountManagementOpen && dialog.open) dialog.close()
  }, [accountManagementOpen])

  useEffect(() => {
    let active = true
    getAuthenticatedAccount()
      .then((account) => {
        if (!active) return
        setProfile(account)
        setDraft({ firstName: account.firstName || '', lastName: account.lastName || '' })
      })
      .catch((error) => {
        if (!active) return
        const message =
          error.status === 401
            ? 'Your session ended. Sign in again to view your account settings.'
            : 'Your profile could not load. Check your connection and try again.'
        setProfileError(message)
        showError('Account Could Not Be Loaded', message, {
          id: 'account-profile-load-error',
        })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [attempt])

  useEffect(() => {
    let active = true
    getDashboardData()
      .then((dashboard) => {
        if (!active) return
        setHousehold(dashboard.household || null)
        const method = dashboard.account?.registrationMethod
        if (method === 'google' || method === 'email_password') {
          setRegistrationMethod(method)
        } else {
          setAuthMethodError(
            'Your sign-in method could not be identified. Reload this page to try again.',
          )
        }
      })
      .catch(() => {
        if (active)
          setAuthMethodError(
            'Your sign-in method could not be loaded. Reload this page to try again.',
          )
      })
      .finally(() => {
        if (active) setAuthMethodLoading(false)
      })
    return () => {
      active = false
    }
  }, [attempt])

  useEffect(() => {
    if (!resumedDeletion || resumedDeletionHandled.current) return
    resumedDeletionHandled.current = true
    setDeletionResumeNotice(
      'You’re signed in with Google again. Choose Continue to finish.',
    )
    setAccountManagementOpen(true)
  }, [resumedDeletion])

  const names = [profile?.firstName, profile?.lastName].filter(Boolean)
  const fullName = names.join(' ')
  const initials = names
    .map((name) => name[0])
    .join('')
    .toUpperCase()
  const dirty =
    Boolean(profile) &&
    (draft.firstName.trim() !== profile.firstName ||
      draft.lastName.trim() !== (profile.lastName || ''))

  // Save name
  async function saveProfile(event) {
    event.preventDefault()
    if (!profile || saving) return
    const firstName = draft.firstName.trim()
    if (!firstName) {
      setProfileError('First name cannot be empty.')
      return
    }
    setProfileError('')
    setNotice('')
    setSaving(true)
    const toastId = showLoading(
      'Saving profile…',
      'Updating your ParentsOS account details.',
    )
    const input = {}
    if (firstName !== profile.firstName) input.firstName = firstName
    if (draft.lastName.trim() !== (profile.lastName || ''))
      input.lastName = draft.lastName.trim()
    try {
      const updated = await updateAccountProfile(input)
      setProfile(updated)
      setDraft({ firstName: updated.firstName || '', lastName: updated.lastName || '' })
      setNotice('Your profile was updated.')
      updateToast(
        toastId,
        'success',
        'Profile Updated',
        'Your account details were saved.',
      )
    } catch (error) {
      const details = error.details ? Object.values(error.details).join(' ') : ''
      const message =
        error.status === 401
          ? 'Your session ended. Sign in again before saving your profile.'
          : error.status === 403
            ? 'You do not have permission to change these profile details.'
            : details ||
              'Your profile could not be updated. Check the details and try again.'
      setProfileError(message)
      updateToast(toastId, 'error', 'Profile Could Not Be Updated', message)
    } finally {
      setSaving(false)
    }
  }

  // Choose what to delete
  function chooseDeletion(scope) {
    setChosenScope(scope)
    setDeletionConfirmed(false)
    setDeletionError('')
    setDeletionErrorCode('')
  }

  // Check before deleting
  function reviewAccountDeletion(event) {
    event.preventDefault()
    if (!deletionScope) return
    setDeletionError('')
    setDeletionErrorCode('')
    setDeletionResumeNotice('')
    if (!deletionReason) {
      setDeletionError('Choose a reason before continuing.')
      return
    }
    if (!deletionConfirmed) {
      setDeletionError('Tick the box to show you understand this can’t be undone.')
      return
    }
    const currentPasswordError = getAccountDeletionCurrentPasswordError(
      registrationMethod,
      currentPassword,
    )
    if (currentPasswordError) {
      setDeletionError(currentPasswordError)
      return
    }
    if (
      registrationMethod === 'google' &&
      !hasRecentAuthentication(Date.now(), undefined, recentAuthenticationAt)
    ) {
      redirectToGoogleReauthentication()
      return
    }
    closeAccountManagement()
    setDeletionReviewOpen(true)
  }

  // Confirm with Google
  function redirectToGoogleReauthentication() {
    if (!profile?.id) return
    const navigation = getAccountDeletionReauthenticationNavigation(location, {
      scope: deletionScope,
      reason: deletionReason,
      deletionConfirmed,
      userId: profile.id,
    })
    closeAccountManagement()
    navigate(navigation.to, {
      replace: navigation.replace,
      state: navigation.state,
    })
  }

  // Close the pop-up
  function closeAccountManagement() {
    setAccountManagementOpen(false)
    if (accountManagementDialog.current?.open) accountManagementDialog.current.close()
  }

  // Delete account
  async function confirmAccountDeletion() {
    setDeletingAccount(true)
    setDeletionError('')
    try {
      const result = await requestAccountDeletion(
        buildAccountDeletionRequest({
          confirmDeletion: true,
          scope: deletionScope,
          reason: deletionReason,
          ...(requiresCurrentPassword(registrationMethod) && currentPassword
            ? { currentPassword }
            : {}),
        }),
      )
      if (!result.data?.deletionCompleted) {
        throw new Error('The account deletion could not be confirmed. Please try again.')
      }
      showSuccess('Account deleted', 'Your ParentsOS account was deleted.')
      navigate('/login', { replace: true })
    } finally {
      setDeletingAccount(false)
    }
  }

  // Account deletion error
  function handleAccountDeletionError(error) {
    if (requiresGoogleAccountDeletionReauthentication(error, registrationMethod)) {
      redirectToGoogleReauthentication()
      return
    }
    const message =
      accountDeletionErrorMessage(error) ||
      'The account could not be deleted. Please try again.'
    setDeletionErrorCode(error.code || '')
    setDeletionError(message)
    setAccountManagementOpen(true)
    showError('Account Could Not Be Deleted', message)
    if (error.code === 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED') {
      setDeletionHousehold(null)
      getMyHousehold()
        .then((household) => {
          setDeletionHousehold(household)
        })
        .catch(() => {
          setDeletionHousehold(null)
        })
    } else {
      setDeletionHousehold(null)
    }
  }

  // Try again
  function retryAccountDetails() {
    setLoading(true)
    setAuthMethodLoading(true)
    setAuthMethodError('')
    setProfileError('')
    setRegistrationMethod('')
    setAttempt((value) => value + 1)
  }

  return (
    <div className="parent-subpage">
      <div className="parent-page-heading">
        <div>
          <h1>Account settings</h1>
          <p>Manage the profile details and security options supported by ParentsOS.</p>
        </div>
      </div>
      {profile && (
        // Your account
        <section className="settings-hero" aria-label="Your account">
          <span className="settings-avatar" aria-hidden="true">
            {initials}
          </span>
          <div>
            <b>{fullName}</b>
            <span>{profile.email}</span>
          </div>
        </section>
      )}
      <div className="settings-layout">
        <div className="settings-column">
          {/* Personal details */}
          <section
            className="parent-panel settings-card"
            aria-labelledby="personal-details-title"
          >
            <div className="settings-card-heading">
              <span className="settings-tile">
                <UserRound size={23} aria-hidden="true" />
              </span>
              <div>
                <h2 id="personal-details-title">Personal details</h2>
                <p>Update your name on this ParentsOS account.</p>
              </div>
            </div>
            {profileError && (
              <p className="parent-form-message is-error" role="alert">
                {profileError}
              </p>
            )}
            {notice && (
              <p className="parent-inline-notice" role="status">
                {notice}
              </p>
            )}
            {(!profile || authMethodError) && !loading && !authMethodLoading && (
              <button
                className="settings-button"
                type="button"
                onClick={retryAccountDetails}
              >
                Try loading account details again
              </button>
            )}
            <form className="settings-name-form" onSubmit={saveProfile}>
              <label>
                First name
                <input
                  value={draft.firstName}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, firstName: event.target.value }))
                  }
                  autoComplete="given-name"
                  required
                  disabled={loading || saving}
                />
              </label>
              <label>
                Last name
                <input
                  value={draft.lastName}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, lastName: event.target.value }))
                  }
                  autoComplete="family-name"
                  disabled={loading || saving}
                />
              </label>
              <label className="is-wide">
                Email address
                <span className="settings-locked">
                  <input
                    type="email"
                    value={profile?.email || ''}
                    readOnly
                    placeholder="Loading account…"
                  />
                  <LockKeyhole size={17} aria-hidden="true" />
                </span>
              </label>
              <button
                className="button"
                type="submit"
                disabled={loading || saving || !dirty}
              >
                {saving ? 'Saving…' : 'Save profile'}
              </button>
            </form>
          </section>
          {/* Manage account */}
          <section
            className="parent-panel settings-card settings-manage-card"
            aria-labelledby="account-management-title"
          >
            <div className="settings-card-heading">
              <span className="settings-tile is-terracotta">
                <Trash2 size={23} aria-hidden="true" />
              </span>
              <div>
                <h2 id="account-management-title">Manage Your Account</h2>
                <p>
                  Review account and household deletion choices, their impact, and the
                  requirements before you continue.
                </p>
              </div>
              <button
                className="settings-button is-danger"
                type="button"
                onClick={() => {
                  setDeletionError('')
                  setDeletionErrorCode('')
                  setDeletionHousehold(null)
                  setDeletionResumeNotice('')
                  setAccountManagementOpen(true)
                }}
                disabled={loading || authMethodLoading || !profile || !registrationMethod}
              >
                Manage Your Account
              </button>
            </div>
            {authMethodError && (
              <p className="parent-form-message is-error" role="alert">
                {authMethodError}
              </p>
            )}
          </section>
        </div>
        <div className="settings-column">
          <ChangePasswordCard
            email={profile?.email}
            registrationMethod={registrationMethod}
          />
          {/* Privacy and family data */}
          <section
            className="parent-panel settings-card"
            aria-labelledby="privacy-data-title"
          >
            <div className="settings-card-heading">
              <span className="settings-tile is-olive">
                <ShieldCheck size={23} aria-hidden="true" />
              </span>
              <div>
                <h2 id="privacy-data-title">Privacy & family data</h2>
                <p>Review the policy information and available account controls.</p>
              </div>
            </div>
            <div className="settings-policy-links">
              <LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>
                <FileText size={20} aria-hidden="true" />
                Read the current Privacy Policy
                <ChevronRight size={18} aria-hidden="true" />
              </LegalPolicyTrigger>
              <LegalPolicyTrigger policyType="terms" onOpen={openLegalPolicy}>
                <Scale size={20} aria-hidden="true" />
                Terms of Use
                <ChevronRight size={18} aria-hidden="true" />
              </LegalPolicyTrigger>
            </div>
            <p className="settings-hint">
              A policy acknowledgement is not blanket consent for optional data
              processing. Gmail and calendar access require separate authorization.
            </p>
          </section>
        </div>
      </div>

      {/* Account deletion pop-up */}
      <dialog
        ref={accountManagementDialog}
        className="account-management-dialog delete-dialog"
        aria-modal="true"
        aria-labelledby="account-management-dialog-title"
        onCancel={(event) => {
          event.preventDefault()
          closeAccountManagement()
        }}
        onClose={() => setAccountManagementOpen(false)}
        onClick={(event) => {
          if (event.target === accountManagementDialog.current) closeAccountManagement()
        }}
      >
        <div className="account-management-dialog__surface">
          <header className="account-management-dialog__header">
            <h2 id="account-management-dialog-title">Delete your account</h2>
            <button
              className="account-management-dialog__close"
              type="button"
              aria-label="Close"
              onClick={closeAccountManagement}
            >
              <X size={20} />
            </button>
          </header>
          <div className="account-management-dialog__body">
            {deletionResumeNotice && deletionScope && (
              <p className="parent-inline-notice" role="status">
                {deletionResumeNotice}
              </p>
            )}
            {authMethodLoading ? (
              <p className="parent-inline-notice" role="status">
                Checking your family details…
              </p>
            ) : (
              <AccountDeletionOptions
                kind={deletionSituation.kind}
                familyName={household?.name}
                choice={deletionChoice}
                onChoose={chooseDeletion}
                disabled={deletingAccount}
              />
            )}
            {deletionScope ? (
              <form
                className="delete-form"
                onSubmit={reviewAccountDeletion}
                noValidate
                aria-busy={deletingAccount}
              >
                <p className="delete-warning">
                  <AlertTriangle size={18} aria-hidden="true" />
                  <span>
                    This happens right away and can’t be undone. Later, we’ll pause
                    accounts for 30 days first, in case you change your mind.
                  </span>
                </p>
                <label className="settings-field">
                  Why are you leaving?
                  <select
                    value={deletionReason}
                    onChange={(event) => setDeletionReason(event.target.value)}
                    required
                    disabled={loading || deletingAccount}
                  >
                    <option value="">Choose a reason</option>
                    {deletionReasons.map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <DeletionReasonDetails
                  reason={deletionReason}
                  value={reasonDetails}
                  onChange={setReasonDetails}
                  disabled={loading || deletingAccount}
                />
                <AccountDeletionPasswordField
                  registrationMethod={registrationMethod}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  disabled={loading || authMethodLoading || deletingAccount}
                />
                <label className="delete-agree">
                  <input
                    type="checkbox"
                    checked={deletionConfirmed}
                    onChange={(event) => setDeletionConfirmed(event.target.checked)}
                    disabled={loading || authMethodLoading || deletingAccount}
                  />
                  <span>I understand this can’t be undone.</span>
                </label>
                {deletionError && (
                  <AccountDeletionInlineError
                    code={deletionErrorCode}
                    message={deletionError}
                    household={deletionHousehold}
                  />
                )}
                <div className="delete-buttons">
                  <button
                    className="settings-button"
                    type="button"
                    onClick={closeAccountManagement}
                  >
                    Keep my account
                  </button>
                  <button
                    className="settings-button is-danger"
                    type="submit"
                    disabled={
                      loading ||
                      authMethodLoading ||
                      deletingAccount ||
                      !profile ||
                      !registrationMethod
                    }
                  >
                    <Trash2 size={17} aria-hidden="true" />
                    Continue
                  </button>
                </div>
              </form>
            ) : (
              <div className="delete-buttons">
                <button
                  className="settings-button"
                  type="button"
                  onClick={closeAccountManagement}
                >
                  Close
                </button>
              </div>
            )}
          </div>
        </div>
      </dialog>

      {/* Final check before deleting */}
      <ConfirmDialog
        className="parent-glass-dialog"
        open={deletionReviewOpen}
        onOpenChange={setDeletionReviewOpen}
        eyebrow="Account deletion"
        title={deletionConfirmationCopy.title}
        description={deletionConfirmationCopy.description}
        confirmText={
          deletionScope === 'household' ? 'Delete account and family' : 'Delete account'
        }
        cancelText="Keep my account"
        variant="destructive"
        onConfirm={confirmAccountDeletion}
        onError={handleAccountDeletionError}
        isLoading={deletingAccount}
      />
    </div>
  )
}
