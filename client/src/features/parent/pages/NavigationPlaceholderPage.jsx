// Page for features not ready yet
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function NavigationPlaceholderPage({
  icon: Icon,
  title,
  description,
  unavailableMessage,
  nextStep,
  nextStepTo,
  nextStepLabel,
}) {
  return (
    <div className="parent-subpage">
      <div className="parent-page-heading">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </div>
      <section
        className="parent-panel navigation-placeholder-panel"
        aria-labelledby="navigation-placeholder-title"
      >
        <span className="navigation-placeholder-icon">
          <Icon size={25} aria-hidden="true" />
        </span>
        <div className="navigation-placeholder-copy">
          <span className="navigation-placeholder-status">NOT AVAILABLE YET</span>
          <h2 id="navigation-placeholder-title">Not available yet</h2>
          <p>{unavailableMessage}</p>
          {nextStep && <p className="navigation-placeholder-next-step">{nextStep}</p>}
          {nextStepTo && (
            <Link className="navigation-placeholder-link" to={nextStepTo}>
              {nextStepLabel || 'Learn more'} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          )}
        </div>
      </section>
    </div>
  )
}
