import { Logo } from '../../../components/common/Logo'
import { Link } from 'react-router-dom'

export function ParentAuthCard({ eyebrow, title, description, children }) {
  return (
    <section className="parent-auth-page">
      <div className="parent-auth-card">
        <div className="parent-auth-header"><Logo /><Link className="parent-auth-home-link" to="/">← Back to Home</Link></div>
        <p className="parent-auth-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="parent-auth-description">{description}</p>
        {children}
      </div>
    </section>
  )
}
