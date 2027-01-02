// Admin pages are closed for now
import { Navigate, useLocation } from 'react-router-dom'

export default function ProtectedRoute() {
  const location = useLocation()
  return <Navigate to="/admin/login" replace state={{ from: location }} />
}
