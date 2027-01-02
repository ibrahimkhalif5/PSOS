// Layout for privacy and terms
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronDown } from 'lucide-react'
import { useCurrentSection } from '../services/useCurrentSection'
import './LegalDocument.css'

// The shared design of the Privacy Policy and Terms of Use pages.
// sectionIds must keep its identity between renders.
export function LegalDocument({
  heading,
  name,
  sections,
  sectionIds,
  icons,
  listIcons,
  returnTo,
  returnState,
  returnLabel,
}) {
  const [current, choose] = useCurrentSection(sectionIds)

  // The address stays the same, so the way back to where the visitor came from is kept.
  function openTopic(event, id) {
    event.preventDefault()
    choose(id)
    event.currentTarget.closest('details')?.removeAttribute('open')
    const section = document.getElementById(id)
    section.scrollIntoView()
    section.focus({ preventScroll: true })
  }

  const topics = sections.map(({ id, title }, index) => {
    const Icon = icons[index]
    return (
      <a
        href={`#${id}`}
        key={id}
        aria-current={current === id ? 'true' : undefined}
        onClick={(event) => openTopic(event, id)}
      >
        <Icon size={20} aria-hidden="true" />
        {title}
      </a>
    )
  })

  return (
    <div className="public-page legal-document">
      <header className="legal-document-top public-top">
        <div className="container">
          <Link to={returnTo} state={returnState} className="public-link">
            <ArrowLeft size={18} aria-hidden="true" />
            {returnLabel}
          </Link>
          <h1>{heading}</h1>
        </div>
      </header>
      <div className="container legal-document-grid">
        <nav className="public-glass legal-document-topics" aria-label={`${name} topics`}>
          {topics}
        </nav>
        <details className="public-glass legal-document-topics-menu">
          <summary>
            On this page <ChevronDown size={20} aria-hidden="true" />
          </summary>
          <nav aria-label={`${name} topics`}>{topics}</nav>
        </details>
        <article>
          {sections.map(({ id, title, body, list, bodyAfterList }, index) => (
            <section
              className="legal-document-section"
              id={id}
              key={id}
              tabIndex={-1}
              aria-labelledby={`${id}-title`}
            >
              <h2 id={`${id}-title`}>
                <span>
                  {index + 1}
                  <span className="sr-only">. </span>
                </span>
                {title}
              </h2>
              {body}
              {list && (
                <ul className={listIcons ? undefined : 'is-plain'}>
                  {list.map(({ name: itemName, text }, row) => {
                    const [Icon, colour] = listIcons?.[row] ?? []
                    return (
                      <li key={text}>
                        {Icon && (
                          <span
                            className={`example-icon is-${colour}`}
                            aria-hidden="true"
                          >
                            <Icon size={21} />
                          </span>
                        )}
                        <p>
                          {itemName && (
                            <>
                              <strong>{itemName}</strong>{' '}
                            </>
                          )}
                          {text}
                        </p>
                      </li>
                    )
                  })}
                </ul>
              )}
              {bodyAfterList}
            </section>
          ))}
          <Link to={returnTo} state={returnState} className="public-link">
            <ArrowLeft size={18} aria-hidden="true" />
            {returnLabel}
          </Link>
        </article>
      </div>
    </div>
  )
}
