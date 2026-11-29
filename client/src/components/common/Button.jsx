import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'

export function Button({ children, variant = 'primary', href = '/admin/login', icon = false }) {
  return <Link className={`button button-${variant}`} to={href}>{children}{icon && <ArrowRight size={16} />}</Link>
}
