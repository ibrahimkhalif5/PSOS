import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Bell, CalendarDays, ChevronDown, CircleUserRound, Home, LogOut, Menu, Settings, UsersRound, X, Link2, SlidersHorizontal } from 'lucide-react'
import { Logo } from '../common/Logo'
import { getAuthenticatedAccount, logoutParent } from '../../features/auth/services/parentAuthService'
import { showLoading, updateToast } from '../ui/notifications/toastService'

const parentNavigation = [
  [Home, 'Home', '/parent/dashboard'],
  [UsersRound, 'Family', '/parent/family'],
  [CalendarDays, 'Calendar', '/parent/calendar'],
  [Link2, 'Connected Accounts', '/parent/accounts'],
  [SlidersHorizontal, 'Summary Preferences', '/parent/preferences'],
  [Settings, 'Account Settings', '/parent/settings'],
]

export default function ParentLayout() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [account, setAccount] = useState(null)

  useEffect(() => {
    getAuthenticatedAccount().then(setAccount).catch(() => setAccount(null))
  }, [])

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

  function closeMobileNav() {
    setMobileNavOpen(false)
  }

  const accountName = [account?.firstName, account?.lastName].filter(Boolean).join(' ') || account?.username || 'Parent account'
  const avatar = accountName.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

  return (
    <div className="parent-app-shell">
      {mobileNavOpen && <button className="parent-mobile-scrim" aria-label="Close navigation" onClick={closeMobileNav} />}
      <aside className={`parent-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
        <div className="parent-sidebar-brand"><Logo /><button type="button" className="parent-mobile-close" aria-label="Close navigation" onClick={closeMobileNav}><X size={19} /></button></div>
        <div className="parent-space-label">YOUR FAMILY SPACE</div>
        <nav aria-label="Parent navigation">
          {parentNavigation.map(([Icon, label, to]) => <NavLink end={to === '/parent/dashboard'} to={to} key={to} onClick={closeMobileNav} className={({ isActive }) => `parent-nav-link ${isActive ? 'is-active' : ''}`}><Icon size={18} /><span>{label}</span></NavLink>)}
        </nav>
        <div className="parent-sidebar-note"><span className="parent-note-icon"><CircleUserRound size={17} /></span><p><b>Your family's space</b><small>Only your household's details.</small></p></div>
        <button className="parent-signout" type="button" onClick={signOut}><LogOut size={17} /> Sign out</button>
      </aside>

      <div className="parent-main-column">
        <header className="parent-topbar">
          <button className="parent-mobile-menu" type="button" aria-label="Open navigation" aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen(true)}><Menu size={21} /></button>
          <Link to="/parent/dashboard" className="parent-mobile-logo"><Logo /></Link>
          <div className="parent-topbar-right">
            <div className="parent-popover-wrap">
              <button className={`parent-notification-button ${notificationsOpen ? 'is-active' : ''}`} type="button" aria-label="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((value) => !value)}><Bell size={19} /><span /></button>
              {notificationsOpen && <div className="parent-popover notification-popover"><b>Coming up for your family</b><p>Olivia’s permission form is due May 8.</p><p>Soccer practice tomorrow at 5:30 PM.</p><small>Sample reminders</small></div>}
            </div>
           <div className="parent-popover-wrap">
              <button className="parent-profile-button" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><span className="parent-avatar">{avatar}</span><span className="parent-profile-name"><b>{accountName}</b><small>Parent account</small></span><ChevronDown size={15} /></button>
              {menuOpen && <div className="parent-popover profile-popover"><Link to="/parent/settings" onClick={() => setMenuOpen(false)}><Settings size={15} /> Account settings</Link><button type="button" onClick={signOut}><LogOut size={15} /> Sign out</button></div>}
            </div>
          </div>
        </header>
        <main className="parent-content"><Outlet context={{ account }} /></main>
        <footer className="parent-content-footer"><span>ParentSOS family space</span><span>Sample dashboard data · Not connected to live accounts</span><span className="parent-legal-links"><Link to="/privacy-policy">Privacy Policy</Link><Link to="/terms-of-service">Terms of Service</Link></span></footer>
      </div>
    </div>
  )
}
