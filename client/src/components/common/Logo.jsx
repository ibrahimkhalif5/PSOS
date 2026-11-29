import { Link } from 'react-router-dom'

export function Logo({ footer = false }) {
  return (
    <Link className={`brand ${footer ? 'brand-footer' : ''}`} to="/" aria-label="ParentSOS home">
      <span className="logo-wordmark"><span>Parent</span><strong>s</strong><b>o</b><i>s</i><small><u /><u /><u /></small></span>
    </Link>
  )
}
