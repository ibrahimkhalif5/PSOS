// Layout for public pages: top menu and footer
import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { Footer } from '../common/Footer'
import { Navbar } from '../common/Navbar'
import './PublicLayout.css'

export default function PublicLayout() {
  const { pathname, hash } = useLocation()

  // Each page opens at its top, not where the last page was scrolled to.
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, hash])

  return (
    <div className="public-shell">
      <Navbar />
      <main>
        <Outlet />
      </main>
      <Footer />
    </div>
  )
}
