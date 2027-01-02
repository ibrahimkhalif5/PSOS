// Terms of Use text
import { Fragment } from 'react'
import { PrivacyPolicyLink } from './PrivacyPolicyLink'
import { getTermsSections } from './termsSections'

export function TermsOfUseContent({ onPrivacyPolicyClick }) {
  return (
    <article
      className="legal-policy legal-policy--terms"
      aria-labelledby="terms-of-use-title"
    >
      <h1 id="terms-of-use-title">Terms of Use</h1>
      {getTermsSections(<PrivacyPolicyLink onClick={onPrivacyPolicyClick} />).map(
        ({ id, title, body, list }, index) => (
          <Fragment key={id}>
            <h2>
              {index + 1}. {title}
            </h2>
            {body}
            {list && (
              <ul>
                {list.map(({ text }) => (
                  <li key={text}>{text}</li>
                ))}
              </ul>
            )}
          </Fragment>
        ),
      )}
    </article>
  )
}
