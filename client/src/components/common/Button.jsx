// Button used across the site
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { getReturnNavigationState } from '../../services/navigationContext'

export function Button({
  children,
  variant = 'primary',
  href = '/admin/login',
  icon = false,
  state,
}) {
  const location = useLocation()
  const navigationState =
    state ?? (href === '/register' ? getReturnNavigationState(location) : undefined)
  return (
    <Link className={`button button-${variant}`} to={href} state={navigationState}>
      {children}
      {icon && <ArrowRight size={16} />}
    </Link>
  )
}
