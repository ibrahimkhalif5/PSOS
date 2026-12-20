import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import ConnectedAccountsPage from './ConnectedAccountsPage'

describe('connected accounts legal policy trigger', () => {
  it('uses the shared in-app Privacy Policy dialog instead of navigating away', () => {
    const markup = renderToStaticMarkup(createElement(
      MemoryRouter,
      null,
      createElement(ConnectedAccountsPage),
    ))
    const policyLink = markup.slice(markup.indexOf('class="integration-privacy-link"'), markup.indexOf('</p>', markup.indexOf('class="integration-privacy-link"')))

    expect(policyLink).toContain('Read our Privacy Policy')
    expect(policyLink).toContain('aria-haspopup="dialog"')
    expect(policyLink).not.toContain('href="/privacy-policy"')
  })
})
