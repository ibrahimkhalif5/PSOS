import { Logo } from './Logo'
import { Link } from 'react-router-dom'

export function Footer() {
  return <footer className="site-footer">
    <div className="container footer-inner">
      <Logo footer />
      <p>© 2026 ParentSOS Inc. Made in Canada.</p>
      <nav className="footer-public-links" aria-label="Public footer links">
        <Link to="/about">About Us</Link>
        <Link to="/privacy-policy">Privacy Policy</Link>
        <Link to="/terms-of-service">Terms of Service</Link>
      </nav>
    </div>
  </footer>
}
