// Layout for parent pages: side menu and top bar
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import {
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Files,
  Home,
  Link2,
  LogOut,
  Menu,
  Settings,
  SlidersHorizontal,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react'
import { Logo } from '../common/Logo'
import { LegalPolicyDialog, LegalPolicyTrigger } from '../legal/LegalPolicyDialog'
import {
  getAuthenticatedAccount,
  logoutParent,
} from '../../features/auth/services/parentAuthService'
import { NotificationBell } from './NotificationBell'
import { showLoading, updateToast } from '../ui/notifications/toastService'
import './ParentPages.css'

// Side menu links
const parentNavigationGroups = [
  {
    id: 'family-space-navigation',
    label: 'YOUR FAMILY SPACE',
    items: [
      [Home, 'Home', '/parent/dashboard', 'Your family dashboard and latest updates.'],
      [
        CalendarDays,
        'My Calendar',
        '/parent/calendar',
        'View and manage your family’s upcoming events.',
      ],
      [
        ClipboardCheck,
        'Action Centre',
        '/parent/actions',
        'Everything that needs your attention, for the whole family, in one place.',
      ],
      [
        UsersRound,
        'My Family',
        '/parent/family',
        'Manage family members and co-parent invitations.',
      ],
      [
        Link2,
        'Connected Accounts',
        '/parent/accounts',
        'Connect and manage Gmail and Google Calendar.',
      ],
      [
        Files,
        'Sources',
        '/parent/sources',
        'Add and review school emails, forms, files and notes.',
      ],
      [
        Sparkles,
        'AI Analysis',
        '/parent/ai-analysis',
        'AI document analysis is not available in this version.',
      ],
    ],
  },
  {
    id: 'manage-navigation',
    label: 'MANAGE',
    items: [
      [
        SlidersHorizontal,
        'Preferences',
        '/parent/preferences',
        'Manage saved summary preferences. Delivery is not active yet.',
      ],
      [
        Settings,
        'Account Settings',
        '/parent/settings',
        'Manage your profile, security, and account.',
      ],
    ],
  },
]

export default function ParentLayout() {
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [account, setAccount] = useState(null)
  const [legalPolicyType, setLegalPolicyType] = useState(null)
  const mobileMenuButton = useRef(null)
  const mobileCloseButton = useRef(null)
  const legalPolicyTrigger = useRef(null)

  const openLegalPolicy = useCallback((policyType, trigger) => {
    if (policyType !== 'privacy' && policyType !== 'terms') return
    legalPolicyTrigger.current =
      trigger || (typeof document !== 'undefined' ? document.activeElement : null)
    setLegalPolicyType(policyType)
  }, [])

  const closeMobileNav = useCallback(() => {
    setMobileNavOpen(false)
    if (mobileNavOpen) mobileMenuButton.current?.focus()
  }, [mobileNavOpen])

  useEffect(() => {
    getAuthenticatedAccount()
      .then(setAccount)
      .catch(() => setAccount(null))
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

  // Sign out
  async function signOut() {
    const toastId = showLoading('Signing out…', 'Closing your secure ParentsOS session.')
    try {
      await logoutParent()
      updateToast(toastId, 'success', 'Signed Out', 'You have been securely signed out.')
    } catch {
      updateToast(
        toastId,
        'error',
        'Sign Out Failed',
        'We could not confirm that your session was closed. Please try again.',
      )
    }
    navigate('/login', { replace: true })
  }

  const accountName =
    [account?.firstName, account?.lastName].filter(Boolean).join(' ') ||
    account?.username ||
    'Parent account'
  const avatar = accountName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()

  return (
    <div className="parent-app-shell">
      {mobileNavOpen && (
        <button
          className="parent-mobile-scrim"
          aria-label="Close navigation"
          onClick={closeMobileNav}
        />
      )}
      {/* Side menu */}
      <aside
        id="parent-sidebar-navigation"
        className={`parent-sidebar ${mobileNavOpen ? 'is-open' : ''}`}
        aria-label="Parent navigation"
      >
        <div className="parent-sidebar-brand">
          <Logo />
          <button
            ref={mobileCloseButton}
            type="button"
            className="parent-mobile-close"
            aria-label="Close navigation"
            onClick={closeMobileNav}
          >
            <X size={19} />
          </button>
        </div>
        <nav aria-label="Parent navigation links">
          {parentNavigationGroups.map(({ id, label, items }) => (
            <section className="parent-navigation-group" key={id} aria-labelledby={id}>
              <h2 className="parent-space-label" id={id}>
                {label}
              </h2>
              <div className="parent-navigation-links">
                {items.map(([Icon, itemLabel, to, description]) => (
                  <NavLink
                    end={to === '/parent/dashboard'}
                    to={to}
                    key={to}
                    title={description}
                    aria-label={`${itemLabel}: ${description}`}
                    onClick={closeMobileNav}
                    className={({ isActive }) =>
                      `parent-nav-link ${isActive ? 'is-active' : ''}`
                    }
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{itemLabel}</span>
                  </NavLink>
                ))}
              </div>
            </section>
          ))}
        </nav>
        <button className="parent-signout" type="button" onClick={signOut}>
          <LogOut size={17} /> Sign out
        </button>
      </aside>

      <div className="parent-main-column">
        {/* Top bar */}
        <header className="parent-topbar">
          <button
            ref={mobileMenuButton}
            className="parent-mobile-menu"
            type="button"
            aria-label="Open navigation"
            aria-controls="parent-sidebar-navigation"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu size={21} />
          </button>
          <Logo to="/parent/dashboard" className="parent-mobile-logo" />
          <div className="parent-topbar-right">
            <NotificationBell onOpen={() => setMenuOpen(false)} />
            <div className="parent-popover-wrap">
              <button
                className="parent-profile-button"
                type="button"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen((value) => !value)}
              >
                <span className="parent-avatar">{avatar}</span>
                <span className="parent-profile-name">
                  <b>{accountName}</b>
                  <small>Parent account</small>
                </span>
                <ChevronDown size={15} />
              </button>
              {menuOpen && (
                <div className="parent-popover profile-popover">
                  <Link to="/parent/settings" onClick={() => setMenuOpen(false)}>
                    <Settings size={15} /> Account settings
                  </Link>
                  <button type="button" onClick={signOut}>
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="parent-content">
          <Outlet context={{ account, openLegalPolicy }} />
        </main>
        <footer className="parent-content-footer">
          <span>© 2026 ParentSOS Inc. Made in Canada.</span>
          <span className="parent-legal-links">
            <LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>
              Privacy Policy
            </LegalPolicyTrigger>
            <LegalPolicyTrigger policyType="terms" onOpen={openLegalPolicy}>
              Terms of Use
            </LegalPolicyTrigger>
          </span>
        </footer>
      </div>
      {legalPolicyType && (
        <LegalPolicyDialog
          policyType={legalPolicyType}
          onClose={() => setLegalPolicyType(null)}
          onPolicyTypeChange={setLegalPolicyType}
          triggerRef={legalPolicyTrigger}
        />
      )}
    </div>
  )
}
