// ParentsOS logo
import { Link } from 'react-router-dom'

export function Logo({ footer = false, to = '/', className = '' }) {
  return (
    <Link
      className={['brand', footer && 'brand-footer', className].filter(Boolean).join(' ')}
      to={to}
      aria-label="ParentsOS home"
    >
      <img
        className="brand-logo"
        src={footer ? '/assets/parentsos-logo-light.png' : '/assets/parentsos-logo.png'}
        alt=""
        width="882"
        height="163"
        decoding="async"
      />
    </Link>
  )
}
