import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { Logo } from './Logo'
import { Button } from './Button'

const navItems = [['Home', '/'], ['About Us', '/about']]

export function Navbar() {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const closeMenu = () => setOpen(false)

  return (
    <header className="navbar" id="top">
      <div className="container nav-inner">
        <Logo />
        <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label="Toggle navigation" aria-expanded={open}>
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
        <nav className={`nav-links ${open ? 'is-open' : ''}`}>
          {navItems.map(([label, href]) => <Link className={location.pathname === href ? 'active' : ''} to={href} key={label} onClick={closeMenu}>{label}</Link>)}
          <div className="nav-actions">
            <Button href="/register" icon>Let's get started</Button>
          </div>
        </nav>
      </div>
    </header>
  )
}
