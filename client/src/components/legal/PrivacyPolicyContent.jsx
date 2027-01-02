// Privacy Policy text
import { Fragment } from 'react'
import { privacySections } from './privacySections'

export function PrivacyPolicyContent() {
  return (
    <article className="legal-policy" aria-labelledby="privacy-policy-title">
      <h1>ParentsOS</h1>
      <h2 id="privacy-policy-title">Privacy Policy</h2>
      {privacySections.map(({ id, title, body, list, bodyAfterList }, index) => (
        <Fragment key={id}>
          <h3>
            {index + 1}. {title}
          </h3>
          {body}
          {list && (
            <ul>
              {list.map(({ name, text }) => (
                <li key={name}>
                  <strong>{name}</strong> {text}
                </li>
              ))}
            </ul>
          )}
          {bodyAfterList}
        </Fragment>
      ))}
    </article>
  )
}
