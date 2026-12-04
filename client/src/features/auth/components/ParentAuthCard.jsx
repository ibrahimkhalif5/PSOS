import { Logo } from '../../../components/common/Logo'
import { Link } from 'react-router-dom'

export function ParentAuthCard({ eyebrow, title, description, children, layout = 'standard', pageClassName = '' }) {
  const splitLayout = layout === 'split'
  const pageClasses = ['parent-auth-page', splitLayout && 'parent-auth-page-split', pageClassName].filter(Boolean).join(' ')

  return (
    <section className={pageClasses}>
      <div className="parent-auth-card">
        <div className="parent-auth-header"><Logo /><Link className="parent-auth-home-link" to="/">← Back to Home</Link></div>
        <p className="parent-auth-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="parent-auth-description">{description}</p>
        {children}
      </div>
      {splitLayout && <aside className="parent-auth-visual" aria-hidden="true"><img src="/assets/parentsos-family-1.png" alt="" /></aside>}
    </section>
  )
}
