// Layout for admin pages
import { Outlet } from 'react-router-dom'
import { Header } from '../../features/admin/components/Header'
import { Sidebar } from '../../features/admin/components/Sidebar'

export default function AdminLayout() {
  return (
    <div className="admin-layout">
      <Sidebar />
      <div className="admin-content">
        <Header />
        <main>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
