import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import { getAuthenticatedAccount, updateAccountProfile } from '../../auth/services/parentAuthService'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'
import { getReturnNavigationState } from '../../../services/navigationContext'

export default function AccountSettingsPage() {
  const location = useLocation()
  const returnNavigationState = getReturnNavigationState(location)
  const [profile, setProfile] = useState(null)
  const [draft, setDraft] = useState({ firstName: '', lastName: '' })
  const [profileError, setProfileError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getAuthenticatedAccount().then((account) => {
      if (!active) return
      setProfile(account)
      setDraft({ firstName: account.firstName || '', lastName: account.lastName || '' })
    }).catch((error) => {
      if (!active) return
      setProfileError(error.message)
      showError('Account Could Not Be Loaded', error.message, { id: 'account-profile-load-error' })
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [attempt])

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
      const message = [error.message, details].filter(Boolean).join(' ')
      setProfileError(message)
      updateToast(toastId, 'error', 'Profile Could Not Be Updated', message)
    } finally {
      setSaving(false)
    }
  }

  return <div className="parent-subpage">
     <div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR PARENT ACCOUNT</p><h1>Account settings</h1><p>Manage the profile details and security options supported by ParentSOS.</p></div></div>
    <div className="parent-page-grid settings-page-grid">
       <section className="parent-panel settings-panel"><div className="preference-section-heading"><span className="preference-icon"><UserRound size={18} /></span><div><h2>Personal details</h2><p>Update your name on this ParentSOS account.</p></div></div>
        {profileError && <p className="parent-form-message is-error" role="alert">{profileError}</p>}
        {notice && <p className="parent-inline-notice" role="status">{notice}</p>}
        {!profile && !loading && <button className="account-action" type="button" onClick={() => { setLoading(true); setProfileError(''); setAttempt((value) => value + 1) }}>Try loading profile again</button>}
        <form className="parent-auth-form settings-profile-form" onSubmit={saveProfile}>
          <label className="settings-field">First name<input value={draft.firstName} onChange={(event) => setDraft((current) => ({ ...current, firstName: event.target.value }))} autoComplete="given-name" required disabled={loading || saving} /></label>
          <label className="settings-field">Last name<input value={draft.lastName} onChange={(event) => setDraft((current) => ({ ...current, lastName: event.target.value }))} autoComplete="family-name" disabled={loading || saving} /></label>
          <label className="settings-field">Email address<input type="email" value={profile?.email || ''} readOnly placeholder="Loading account…" /></label>
          <button className="button small-parent-button" type="submit" disabled={loading || saving || !dirty}>{saving ? 'Saving…' : 'Save profile'}</button>
        </form>
      </section>
       <section className="parent-panel security-settings-panel"><span className="preference-icon security-icon"><LockKeyhole size={18} /></span><p className="parent-eyebrow">ACCOUNT ACCESS</p><h2>Password & security</h2><p>Password reset is available by email for verified password accounts. Google accounts continue to use Google sign-in. A signed-in password-change API is not available.</p><Link className="account-action" to="/forgot-password" state={{ email: profile?.email, ...returnNavigationState }}>Request password reset</Link></section>
    </div>

    <section className="parent-panel privacy-settings-panel">
      <div className="preference-section-heading"><span className="preference-icon"><ShieldCheck size={18} /></span><div><h2>Privacy & family data</h2><p>Review the policy information and available account controls.</p></div></div>
       <p className="settings-privacy-policy"><Link to="/privacy-policy" state={returnNavigationState}>Read the current Privacy Policy</Link> · <Link to="/terms-of-service" state={returnNavigationState}>Terms of Use</Link></p>
        <p className="settings-privacy-unavailable" role="status">Privacy-record retrieval and account deletion are not available through the backend. Google connections can be reviewed and disconnected in <Link to="/parent/accounts">Connected Accounts</Link>.</p>
      <p className="demo-footnote">A policy acknowledgement is not blanket consent for optional data processing. Gmail and calendar access require separate authorization.</p>
    </section>
  </div>
}
