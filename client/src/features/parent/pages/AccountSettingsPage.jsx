import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { AlertTriangle, House, LockKeyhole, ShieldCheck, Trash2, UserRound, UsersRound, X } from 'lucide-react'
import { getAuthenticatedAccount, requestAccountDeletion, updateAccountProfile } from '../../auth/services/parentAuthService'
import { AccountDeletionInlineError } from '../components/AccountDeletionInlineError'
import { AccountDeletionPasswordField } from '../components/AccountDeletionPasswordField'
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
import { showError, showLoading, showSuccess, updateToast } from '../../../components/ui/notifications/toastService'
import { getReturnNavigationState } from '../../../services/navigationContext'
import { accountDeletionErrorMessage } from './accountDeletionErrorMessage'
import { getAccountDeletionConfirmationCopy } from './accountDeletionConfirmationCopy'
import { LegalPolicyTrigger } from '../../../components/legal/LegalPolicyDialog'
import {
  ACCOUNT_DELETION_EXPLANATION_MAX_LENGTH,
  buildAccountDeletionRequest,
  changeAccountDeletionReason,
  getAccountDeletionCurrentPasswordError,
  getAccountDeletionExplanationError,
} from './accountDeletionForm'

const deletionReasons = [
  ['not_using_service', 'I no longer use ParentSOS'],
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
  const resumedDeletion = useRef(getAccountDeletionResumeState(location.state?.resumeAccountDeletion)).current
  const resumedDeletionHandled = useRef(false)
  const [recentAuthenticationAt] = useState(() => (
    Number.isSafeInteger(location.state?.recentAuthenticationAt)
      ? location.state.recentAuthenticationAt
      : undefined
  ))
  const returnNavigationState = getReturnNavigationState(location)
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
  const [deletionScope, setDeletionScope] = useState(() => resumedDeletion?.scope || 'account')
  const deletionConfirmationCopy = getAccountDeletionConfirmationCopy(deletionScope)
  const [deletionFeedback, setDeletionFeedback] = useState(() => ({
    reason: resumedDeletion?.reason || '',
    explanation: resumedDeletion?.explanation || '',
  }))
  const [deletionExplanationError, setDeletionExplanationError] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [deletionConfirmed, setDeletionConfirmed] = useState(() => resumedDeletion?.deletionConfirmed || false)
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
    getAuthenticatedAccount().then((account) => {
      if (!active) return
      setProfile(account)
      setDraft({ firstName: account.firstName || '', lastName: account.lastName || '' })
    }).catch((error) => {
      if (!active) return
      const message = error.status === 401
        ? 'Your session ended. Sign in again to view your account settings.'
        : 'Your profile could not load. Check your connection and try again.'
      setProfileError(message)
      showError('Account Could Not Be Loaded', message, { id: 'account-profile-load-error' })
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    let active = true
    getDashboardData().then((dashboard) => {
      if (!active) return
      const method = dashboard.account?.registrationMethod
      if (method === 'google' || method === 'email_password') {
        setRegistrationMethod(method)
      } else {
        setAuthMethodError('Your sign-in method could not be identified. Reload this page to try again.')
      }
    }).catch(() => {
      if (active) setAuthMethodError('Your sign-in method could not be loaded. Reload this page to try again.')
    }).finally(() => {
      if (active) setAuthMethodLoading(false)
    })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (!resumedDeletion || resumedDeletionHandled.current) return
    resumedDeletionHandled.current = true
    setDeletionResumeNotice('Google sign-in verified. Review deletion to continue.')
    setAccountManagementOpen(true)
  }, [resumedDeletion])

  const dirty = Boolean(profile) && (draft.firstName.trim() !== profile.firstName || draft.lastName.trim() !== (profile.lastName || ''))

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
    const toastId = showLoading('Saving profile…', 'Updating your ParentSOS account details.')
    const input = {}
    if (firstName !== profile.firstName) input.firstName = firstName
    if (draft.lastName.trim() !== (profile.lastName || '')) input.lastName = draft.lastName.trim()
    try {
      const updated = await updateAccountProfile(input)
      setProfile(updated)
      setDraft({ firstName: updated.firstName || '', lastName: updated.lastName || '' })
      setNotice('Your profile was updated.')
      updateToast(toastId, 'success', 'Profile Updated', 'Your account details were saved.')
    } catch (error) {
      const details = error.details ? Object.values(error.details).join(' ') : ''
      const message = error.status === 401
        ? 'Your session ended. Sign in again before saving your profile.'
        : error.status === 403
          ? 'You do not have permission to change these profile details.'
          : details || 'Your profile could not be updated. Check the details and try again.'
      setProfileError(message)
      updateToast(toastId, 'error', 'Profile Could Not Be Updated', message)
    } finally {
      setSaving(false)
    }
  }

  function reviewAccountDeletion(event) {
    event.preventDefault()
    setDeletionError('')
    setDeletionErrorCode('')
    setDeletionResumeNotice('')
    const explanationError = getAccountDeletionExplanationError(
      deletionFeedback.reason,
      deletionFeedback.explanation,
    )
    setDeletionExplanationError(explanationError)
    if (explanationError) return
    if (!deletionFeedback.reason) {
      setDeletionError('Choose a reason before continuing.')
      return
    }
    if (!deletionConfirmed) {
      setDeletionError('Confirm that you understand this deletion is permanent.')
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
    if (registrationMethod === 'google' && !hasRecentAuthentication(Date.now(), undefined, recentAuthenticationAt)) {
      redirectToGoogleReauthentication()
      return
    }
    closeAccountManagement()
    setDeletionReviewOpen(true)
  }

  function redirectToGoogleReauthentication() {
    const navigation = getAccountDeletionReauthenticationNavigation(location, {
      scope: deletionScope,
      reason: deletionFeedback.reason,
      explanation: deletionFeedback.explanation,
      deletionConfirmed,
    })
    closeAccountManagement()
    navigate(navigation.to, {
      replace: navigation.replace,
      state: navigation.state,
    })
  }

  function closeAccountManagement() {
    setAccountManagementOpen(false)
    if (accountManagementDialog.current?.open) accountManagementDialog.current.close()
  }

  async function confirmAccountDeletion() {
    setDeletingAccount(true)
    setDeletionError('')
    try {
      const result = await requestAccountDeletion(buildAccountDeletionRequest({
        confirmDeletion: true,
        scope: deletionScope,
        reason: deletionFeedback.reason,
        explanation: deletionFeedback.explanation,
        ...(requiresCurrentPassword(registrationMethod) && currentPassword ? { currentPassword } : {}),
      }))
      if (!result.data?.deletionCompleted) {
        throw new Error('The account deletion could not be confirmed. Please try again.')
      }
      showSuccess('Account deleted', 'Your ParentSOS account was deleted.')
      navigate('/login', { replace: true })
    } finally {
      setDeletingAccount(false)
    }
  }

  function handleAccountDeletionError(error) {
    if (requiresGoogleAccountDeletionReauthentication(error, registrationMethod)) {
      redirectToGoogleReauthentication()
      return
    }
    const message = accountDeletionErrorMessage(error) || 'The account could not be deleted. Please try again.'
    setDeletionErrorCode(error.code || '')
    setDeletionError(message)
    setAccountManagementOpen(true)
    showError('Account Could Not Be Deleted', message)
    if (error.code === 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED') {
      setDeletionHousehold(null)
      getMyHousehold().then((household) => {
        setDeletionHousehold(household)
      }).catch(() => {
        setDeletionHousehold(null)
      })
    } else {
      setDeletionHousehold(null)
    }
  }

  function retryAccountDetails() {
    setLoading(true)
    setAuthMethodLoading(true)
    setAuthMethodError('')
    setProfileError('')
    setRegistrationMethod('')
    setAttempt((value) => value + 1)
  }

  return <div className="parent-subpage">
     <div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR PARENT ACCOUNT</p><h1>Account settings</h1><p>Manage the profile details and security options supported by ParentSOS.</p></div></div>
    <div className="parent-page-grid settings-page-grid">
       <section className="parent-panel settings-panel"><div className="preference-section-heading"><span className="preference-icon"><UserRound size={18} /></span><div><h2>Personal details</h2><p>Update your name on this ParentSOS account.</p></div></div>
        {profileError && <p className="parent-form-message is-error" role="alert">{profileError}</p>}
        {notice && <p className="parent-inline-notice" role="status">{notice}</p>}
         {(!profile || authMethodError) && !loading && !authMethodLoading && <button className="account-action" type="button" onClick={retryAccountDetails}>Try loading account details again</button>}
        <form className="parent-auth-form settings-profile-form" onSubmit={saveProfile}>
          <label className="settings-field">First name<input value={draft.firstName} onChange={(event) => setDraft((current) => ({ ...current, firstName: event.target.value }))} autoComplete="given-name" required disabled={loading || saving} /></label>
          <label className="settings-field">Last name<input value={draft.lastName} onChange={(event) => setDraft((current) => ({ ...current, lastName: event.target.value }))} autoComplete="family-name" disabled={loading || saving} /></label>
          <label className="settings-field">Email address<input type="email" value={profile?.email || ''} readOnly placeholder="Loading account…" /></label>
          <button className="button small-parent-button" type="submit" disabled={loading || saving || !dirty}>{saving ? 'Saving…' : 'Save profile'}</button>
        </form>
      </section>
        <section className="parent-panel security-settings-panel"><span className="preference-icon security-icon"><LockKeyhole size={18} /></span><p className="parent-eyebrow">ACCOUNT ACCESS</p><h2>Password & security</h2><p>Reset your password by email. If you use Google to sign in, manage your password through your Google account.</p><Link className="account-action" to="/forgot-password" state={{ email: profile?.email, ...returnNavigationState }}>Request password reset</Link></section>
    </div>

    <section className="parent-panel privacy-settings-panel">
      <div className="preference-section-heading"><span className="preference-icon"><ShieldCheck size={18} /></span><div><h2>Privacy & family data</h2><p>Review the policy information and available account controls.</p></div></div>
        <p className="settings-privacy-policy">
          <LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>Read the current Privacy Policy</LegalPolicyTrigger>
          {' · '}
          <LegalPolicyTrigger policyType="terms" onOpen={openLegalPolicy}>Terms of Use</LegalPolicyTrigger>
        </p>
      <p className="demo-footnote">A policy acknowledgement is not blanket consent for optional data processing. Gmail and calendar access require separate authorization.</p>
      <section className="account-management-card" aria-labelledby="account-management-title">
        <div className="account-management-card__icon" aria-hidden="true"><UsersRound size={21} /></div>
        <div className="account-management-card__copy">
          <h3 id="account-management-title">Manage Your Account</h3>
          <p>Review account and household deletion choices, their impact, and the requirements before you continue.</p>
          {authMethodError && <p className="parent-form-message is-error" role="alert">{authMethodError}</p>}
        </div>
        <button className="account-management-trigger" type="button" onClick={() => { setDeletionError(''); setDeletionErrorCode(''); setDeletionHousehold(null); setDeletionResumeNotice(''); setAccountManagementOpen(true) }} disabled={loading || authMethodLoading || !profile || !registrationMethod}>
          <Trash2 size={16} />Manage Your Account
        </button>
      </section>
    </section>

    <dialog
      ref={accountManagementDialog}
      className="account-management-dialog"
      aria-modal="true"
      aria-labelledby="account-management-dialog-title"
      aria-describedby="account-management-dialog-description"
      onCancel={(event) => { event.preventDefault(); closeAccountManagement() }}
      onClose={() => setAccountManagementOpen(false)}
      onClick={(event) => { if (event.target === accountManagementDialog.current) closeAccountManagement() }}
    >
      <div className="account-management-dialog__surface">
        <header className="account-management-dialog__header">
          <div>
            <p className="parent-eyebrow">ACCOUNT MANAGEMENT</p>
            <h2 id="account-management-dialog-title">Manage Your Account</h2>
            <p id="account-management-dialog-description">Choose what to delete. Review the effects before you confirm.</p>
          </div>
          <button className="account-management-dialog__close" type="button" aria-label="Close account management" onClick={closeAccountManagement}><X size={20} /></button>
        </header>
        <div className="account-management-dialog__body">
          {deletionResumeNotice && <p className="parent-inline-notice" role="status">{deletionResumeNotice}</p>}
          <form className="deletion-form" onSubmit={reviewAccountDeletion} noValidate aria-busy={deletingAccount}>
            <fieldset className="deletion-options" disabled={loading || authMethodLoading || deletingAccount}>
              <legend>Choose a deletion option</legend>
              <label className={`deletion-option${deletionScope === 'account' ? ' is-selected' : ''}`}>
                <input type="radio" name="deletionScope" value="account" checked={deletionScope === 'account'} onChange={() => setDeletionScope('account')} />
                <span className="deletion-option__icon" aria-hidden="true"><UserRound size={17} /></span>
                <span className="deletion-option__content">
                  <strong>Delete my account</strong>
                  <span>Your account and related ParentsOS information will be removed. If you own a household, its family records will also be deleted after co-parent access has been removed.</span>
                  <span className="deletion-option__warning"><AlertTriangle size={14} />If you have co-parent access, ask the primary owner to remove you in Family settings. If you own the household, remove the co-parent there first.</span>
                </span>
              </label>
              <label className={`deletion-option${deletionScope === 'household' ? ' is-selected' : ''}`}>
                <input type="radio" name="deletionScope" value="household" checked={deletionScope === 'household'} onChange={() => setDeletionScope('household')} />
                <span className="deletion-option__icon" aria-hidden="true"><House size={17} /></span>
                <span className="deletion-option__content">
                  <strong>Delete my account and household</strong>
                  <span>For the primary owner. This removes your account, household, and family records. The other adult’s account is not deleted.</span>
                  <span className="deletion-option__warning"><AlertTriangle size={14} />Remove all co-parent access in Family settings before continuing.</span>
                </span>
              </label>
            </fieldset>
            <label className="settings-field">Reason for leaving<select value={deletionFeedback.reason} onChange={(event) => {
              setDeletionFeedback((current) => changeAccountDeletionReason(current, event.target.value))
              setDeletionExplanationError('')
            }} required disabled={loading || deletingAccount}>
              <option value="">Select a reason</option>
              {deletionReasons.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select></label>
            {deletionFeedback.reason === 'other' && <label className="settings-field deletion-explanation-field">
              Please tell us why you're leaving
              <textarea
                value={deletionFeedback.explanation}
                onChange={(event) => {
                  setDeletionFeedback((current) => ({ ...current, explanation: event.target.value }))
                  setDeletionExplanationError('')
                }}
                placeholder="Briefly explain your reason. Do not include sensitive details."
                maxLength={ACCOUNT_DELETION_EXPLANATION_MAX_LENGTH}
                required
                aria-invalid={Boolean(deletionExplanationError)}
                aria-describedby={deletionExplanationError ? 'deletion-explanation-error' : undefined}
                disabled={loading || deletingAccount}
              />
              {deletionExplanationError && <span id="deletion-explanation-error" className="deletion-explanation-error" role="alert">{deletionExplanationError}</span>}
            </label>}
            <AccountDeletionPasswordField
              registrationMethod={registrationMethod}
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              disabled={loading || authMethodLoading || deletingAccount}
            />
            <label className="deletion-confirmation"><input type="checkbox" checked={deletionConfirmed} onChange={(event) => setDeletionConfirmed(event.target.checked)} disabled={loading || authMethodLoading || deletingAccount} /><span>I understand I can’t restore my account from ParentsOS.</span></label>
            {deletionError && <AccountDeletionInlineError
              code={deletionErrorCode}
              message={deletionError}
              household={deletionHousehold}
            />}
            <footer className="account-management-dialog__footer">
              <button className="account-management-cancel" type="button" onClick={closeAccountManagement}>Cancel</button>
              <button className="account-action deletion-action" type="submit" disabled={loading || authMethodLoading || deletingAccount || !profile || !registrationMethod}><Trash2 size={14} />Review deletion</button>
            </footer>
          </form>
        </div>
      </div>
    </dialog>

    <ConfirmDialog
      className="parent-glass-dialog"
      open={deletionReviewOpen}
      onOpenChange={setDeletionReviewOpen}
      eyebrow="Account deletion"
      title={deletionConfirmationCopy.title}
      description={deletionConfirmationCopy.description}
      confirmText="Delete account"
      cancelText="Keep my account"
      variant="destructive"
      onConfirm={confirmAccountDeletion}
      onError={handleAccountDeletionError}
      isLoading={deletingAccount}
    />
  </div>
}
