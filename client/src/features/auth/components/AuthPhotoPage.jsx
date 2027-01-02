// Photo layout for account pages
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Logo } from '../../../components/common/Logo'
import './AuthPhotoPage.css'

// The page shown for a password reset or an invitation: the form on one side, a family photo with a short note on the other.
export function AuthPhotoPage({
  title,
  lead,
  icon: Icon,
  tone = 'teal',
  photo,
  photoOnPhone = false,
  aside,
  asideLabel,
  backTo,
  backLabel,
  backState,
  children,
}) {
  const heading = useRef(null)
  const shownTitle = useRef(title)

  // When the page moves to its next step, screen readers and keyboards start from the new heading.
  useEffect(() => {
    if (shownTitle.current === title) return
    shownTitle.current = title
    heading.current?.focus()
  }, [title])

  return (
    <main className={`auth-photo-page ${photoOnPhone ? 'has-phone-photo' : ''}`}>
      <div className="auth-photo-card">
        <div className="auth-photo-main">
          <div className="auth-photo-top">
            <Logo />
            <Link to={backTo} state={backState}>
              <ArrowLeft size={18} aria-hidden="true" />
              {backLabel}
            </Link>
          </div>
          <div className="auth-photo-content">
            {Icon && (
              <span className={`auth-photo-icon is-${tone}`}>
                <Icon size={29} aria-hidden="true" />
              </span>
            )}
            <h1 ref={heading} tabIndex={-1}>
              {title}
            </h1>
            <p className="auth-photo-lead">{lead}</p>
            {children}
          </div>
        </div>
        <div className="auth-photo-side">
          <img src={photo} alt="" decoding="async" />
          <ul className="auth-photo-notes" aria-label={asideLabel}>
            {aside}
          </ul>
        </div>
      </div>
    </main>
  )
}
