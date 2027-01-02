// Admin side menu
import { LayoutDashboard, LogOut } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Logo } from '../../../components/common/Logo'

export function Sidebar() {
  const navigate = useNavigate()
  function handleLogout() {
    navigate('/')
  }
  return (
    <aside className="admin-sidebar">
      <Logo />
      <nav>
        <Link className="admin-nav-active" to="/admin/dashboard">
          <LayoutDashboard size={17} />
          Overview
        </Link>
      </nav>
      <button className="admin-logout" onClick={handleLogout}>
        <LogOut size={17} />
        Log out
      </button>
    </aside>
  )
}
