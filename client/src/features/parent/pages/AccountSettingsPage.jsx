import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { LockKeyhole, ShieldCheck, UserRound } from 'lucide-react'
import { getAuthenticatedAccount } from '../../auth/services/parentAuthService'
import { showError } from '../../../components/ui/notifications/toastService'

export default function AccountSettingsPage() {
  const [profile, setProfile] = useState(null)
  const [profileError, setProfileError] = useState('')

  useEffect(() => {
    getAuthenticatedAccount().then(setProfile).catch((error) => {
      setProfileError(error.message)
      showError('Account Could Not Be Loaded', error.message, { id: 'account-profile-load-error' })
    })
  }, [])

  const fullName = [profile?.firstName, profile?.lastName].filter(Boolean).join(' ')
  return <div className="parent-subpage">
     <div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR PARENT ACCOUNT</p><h1>Account settings</h1><p>View your account details and privacy settings.</p></div></div>
    <div className="parent-page-grid settings-page-grid">
       <section className="parent-panel settings-panel"><div className="preference-section-heading"><span className="preference-icon"><UserRound size={18} /></span><div><h2>Personal details</h2><p>Your name and email address.</p></div></div>
        {profileError && <p className="parent-form-message is-error" role="alert">{profileError}</p>}
        <label className="settings-field">Name<input value={fullName} readOnly placeholder="Loading account…" /></label>
        <label className="settings-field">Email address<input type="email" value={profile?.email || ''} readOnly placeholder="Loading account…" /></label>
         <p className="demo-footnote">Profile editing isn't available yet.</p>
      </section>
       <section className="parent-panel security-settings-panel"><span className="preference-icon security-icon"><LockKeyhole size={18} /></span><p className="parent-eyebrow">ACCOUNT ACCESS</p><h2>Password & security</h2><p>Email verification and sign-out are available. Password recovery and password changes aren't available yet.</p><Link className="account-action" to="/forgot-password">Password recovery status</Link></section>
    </div>

    <section className="parent-panel privacy-settings-panel">
      <div className="preference-section-heading"><span className="preference-icon"><ShieldCheck size={18} /></span><div><h2>Privacy & family data</h2><p>Review the policy information and available account controls.</p></div></div>
      <p className="settings-privacy-policy"><Link to="/privacy-policy">Read the current Privacy Policy</Link></p>
       <p className="settings-privacy-unavailable" role="status">Privacy records and account deletion aren't available yet.</p>
      <p className="demo-footnote">A policy acknowledgement is not blanket consent for optional data processing. Gmail and calendar access require separate authorization.</p>
    </section>
  </div>
}
