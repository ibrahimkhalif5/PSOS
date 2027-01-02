// Footer for public pages
import { Logo } from './Logo'
import { Link, useLocation } from 'react-router-dom'
import { getReturnNavigationState } from '../../services/navigationContext'

export function Footer() {
  const location = useLocation()
  const returnNavigation = getReturnNavigationState(location)
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <Logo footer />
        <p>© 2026 ParentSOS Inc. Made in Canada.</p>
        <nav className="footer-public-links" aria-label="Public footer links">
          <Link to="/about">About Us</Link>
          <Link to="/questions">Questions</Link>
          <Link to="/privacy-policy" state={returnNavigation}>Privacy Policy</Link>
          <Link to="/terms-of-service" state={returnNavigation}>Terms of Use</Link>
        </nav>
      </div>
    </footer>
  )
}
