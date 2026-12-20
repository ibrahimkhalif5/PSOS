import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Bell, CalendarDays, ChevronDown, ClipboardCheck, Files, Home, LogOut, Mail, Menu, Settings, ShieldCheck, SlidersHorizontal, Sparkles, UsersRound, X } from 'lucide-react'
import { Logo } from '../common/Logo'
import { LegalPolicyDialog, LegalPolicyTrigger } from '../legal/LegalPolicyDialog'
import { getAuthenticatedAccount, logoutParent } from '../../features/auth/services/parentAuthService'
import { showLoading, updateToast } from '../ui/notifications/toastService'

const parentNavigationGroups = [
  {
      id: 'family-space-navigation',
      label: 'YOUR FAMILY SPACE',
      items: [
      [Home, 'Home', '/parent/dashboard', 'Your family dashboard and latest updates.'],
      [CalendarDays, 'My Calendar', '/parent/calendar', 'View and manage your family’s upcoming events.'],
      [ClipboardCheck, 'Shared Tasks', '/parent/actions', 'Find items shared with your household. This area is not available yet.'],
      [UsersRound, 'My Family', '/parent/family', 'Manage family members and co-parent invitations.'],
      [Mail, 'Connected Accounts', '/parent/accounts', 'Connect and manage Gmail and Google Calendar.'],
      [Files, 'Documents & Forms', '/parent/documents', 'Documents and uploads are not available yet.'],
      [Sparkles, 'AI Analysis', '/parent/ai-analysis', 'AI document analysis is not available in this version.'],
      ],
  },
  {
      id: 'manage-navigation',
      label: 'MANAGE',
      items: [
      [SlidersHorizontal, 'Preferences', '/parent/preferences', 'Manage saved summary preferences. Delivery is not active yet.'],
      [Settings, 'Account Settings', '/parent/settings', 'Manage your profile, security, and account.'],
      ],
  },
]

export default function ParentLayout() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [account, setAccount] = useState(null)
  const [legalPolicyType, setLegalPolicyType] = useState(null)
  const mobileMenuButton = useRef(null)
  const mobileCloseButton = useRef(null)
  const legalPolicyTrigger = useRef(null)

  const openLegalPolicy = useCallback((policyType, trigger) => {
    if (policyType !== 'privacy' && policyType !== 'terms') return
    legalPolicyTrigger.current = trigger || (typeof document !== 'undefined' ? document.activeElement : null)
    setLegalPolicyType(policyType)
  }, [])

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false)
    if (mobileNavOpen) mobileMenuButton.current?.focus()
  }, [mobileNavOpen])

  useEffect(() => {
    getAuthenticatedAccount().then(setAccount).catch(() => setAccount(null))
    function updateAccount(event) {
      if (event.detail?.id) setAccount(event.detail)
    }
    window.addEventListener('parentsos:account-updated', updateAccount)
    return () => window.removeEventListener('parentsos:account-updated', updateAccount)
  }, [])

  useEffect(() => {
    if (!mobileNavOpen) return undefined

    mobileCloseButton.current?.focus()
    function closeOnEscape(event) {
      if (event.key === 'Escape') closeMobileNav()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [closeMobileNav, mobileNavOpen])

  async function signOut() {
    const toastId = showLoading('Signing out…', 'Closing your secure ParentSOS session.')
    try {
      await logoutParent()
      updateToast(toastId, 'success', 'Signed Out', 'You have been securely signed out.')
    } catch {
      updateToast(toastId, 'error', 'Sign Out Failed', 'We could not confirm that your session was closed. Please try again.')
    }
    navigate('/login', { replace: true })
  }

  const accountName = [account?.firstName, account?.lastName].filter(Boolean).join(' ') || account?.username || 'Parent account'
  const avatar = accountName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  return (
    <div className="parent-app-shell">
      {mobileNavOpen && <button className="parent-mobile-scrim" aria-label="Close navigation" onClick={closeMobileNav} />}
      <aside id="parent-sidebar-navigation" className={`parent-sidebar ${mobileNavOpen ? 'is-open' : ''}`} aria-label="Parent navigation">
        <div className="parent-sidebar-brand"><Logo /><button ref={mobileCloseButton} type="button" className="parent-mobile-close" aria-label="Close navigation" onClick={closeMobileNav}><X size={19} /></button></div>
        <nav aria-label="Parent navigation links">
          {parentNavigationGroups.map(({ id, label, items }) => <section className="parent-navigation-group" key={id} aria-labelledby={id}>
            <h2 className="parent-space-label" id={id}>{label}</h2>
            <div className="parent-navigation-links">
              {items.map(([Icon, itemLabel, to, description]) => <NavLink end={to === '/parent/dashboard'} to={to} key={to} title={description} aria-label={`${itemLabel}: ${description}`} onClick={closeMobileNav} className={({ isActive }) => `parent-nav-link ${isActive ? 'is-active' : ''}`}><Icon size={18} aria-hidden="true" /><span>{itemLabel}</span></NavLink>)}
            </div>
          </section>)}
        </nav>
        <div className="parent-sidebar-note" role="note" aria-labelledby="parent-family-space-title">
          <span className="parent-note-icon"><ShieldCheck size={19} aria-hidden="true" /></span>
          <div className="parent-sidebar-note-copy">
            <b id="parent-family-space-title">Your Family Space</b>
            <small>Your household is protected</small>
          </div>
          <p className="parent-sidebar-note-description">Your household information is available to authorized family members.</p>
        </div>
        <button className="parent-signout" type="button" onClick={signOut}><LogOut size={17} /> Sign out</button>
      </aside>

      <div className="parent-main-column">
        <header className="parent-topbar">
          <button ref={mobileMenuButton} className="parent-mobile-menu" type="button" aria-label="Open navigation" aria-controls="parent-sidebar-navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}><Menu size={21} /></button>
          <Link to="/parent/dashboard" className="parent-mobile-logo"><Logo /></Link>
          <div className="parent-topbar-right">
            <div className="parent-popover-wrap">
              <button className={`parent-notification-button ${notificationsOpen ? 'is-active' : ''}`} type="button" aria-label="Notifications status" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((value) => !value)}><Bell size={19} /></button>
              {notificationsOpen && <div className="parent-popover notification-popover" role="status"><b>Notifications aren’t available yet</b><p>Check back here for important updates from your family space.</p></div>}
            </div>
           <div className="parent-popover-wrap">
              <button className="parent-profile-button" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><span className="parent-avatar">{avatar}</span><span className="parent-profile-name"><b>{accountName}</b><small>Parent account</small></span><ChevronDown size={15} /></button>
              {menuOpen && <div className="parent-popover profile-popover"><Link to="/parent/settings" onClick={() => setMenuOpen(false)}><Settings size={15} /> Account settings</Link><button type="button" onClick={signOut}><LogOut size={15} /> Sign out</button></div>}
            </div>
          </div>
        </header>
        <main className="parent-content"><Outlet context={{ account, openLegalPolicy }} /></main>
        <footer className="parent-content-footer">
          <span>ParentSOS family space</span>
          <span className="parent-legal-links">
            <LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>Privacy Policy</LegalPolicyTrigger>
            <LegalPolicyTrigger policyType="terms" onOpen={openLegalPolicy}>Terms of Service</LegalPolicyTrigger>
          </span>
        </footer>
      </div>
      {legalPolicyType && <LegalPolicyDialog
        policyType={legalPolicyType}
        onClose={() => setLegalPolicyType(null)}
        onPolicyTypeChange={setLegalPolicyType}
        triggerRef={legalPolicyTrigger}
      />}
    </div>
  )
}
