// Admin top bar
import { Bell } from 'lucide-react'

export function Header() {
  return (
    <header className="admin-header">
      <div>
        <p className="eyebrow">Admin workspace</p>
        <h1>Dashboard overview</h1>
      </div>
      <div className="admin-profile">
        <button aria-label="Notifications">
          <Bell size={18} />
        </button>
        <span className="admin-avatar">AD</span>
        <div>
          <b>Admin user</b>
          <small>Administrator</small>
        </div>
      </div>
    </header>
  )
}
