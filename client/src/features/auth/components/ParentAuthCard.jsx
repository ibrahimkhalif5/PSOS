// Card for sign-in and register pages
import { Logo } from '../../../components/common/Logo'
import { Link, useLocation } from 'react-router-dom'
import {
  getContextualBackLabel,
  getSafeInternalLocation,
} from '../../../services/navigationContext'

export function ParentAuthCard({
  eyebrow,
  title,
  description,
  children,
  layout = 'standard',
  pageClassName = '',
  backTo,
  backLabel,
  backState,
}) {
  const location = useLocation()
  const returnTo = getSafeInternalLocation(backTo ?? location.state?.returnTo, '/')
  const returnLinkLabel = backLabel || getContextualBackLabel(returnTo)
  const returnLinkState = backState ?? location.state?.returnState
  const splitLayout = layout === 'split'
  const pageClasses = [
    'parent-auth-page',
    splitLayout && 'parent-auth-page-split',
    pageClassName,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <section className={pageClasses}>
      <div className="parent-auth-card">
        <div className="parent-auth-header">
          <Logo />
          <Link className="parent-auth-home-link" to={returnTo} state={returnLinkState}>
            ← {returnLinkLabel}
          </Link>
        </div>
        <p className="parent-auth-eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p className="parent-auth-description">{description}</p>
        {children}
      </div>
    </section>
  )
}
