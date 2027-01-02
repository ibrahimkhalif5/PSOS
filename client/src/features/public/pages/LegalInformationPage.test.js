import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LegalInformationPage } from './LegalInformationPage'
import { PrivacyPolicyContent } from '../../../components/legal/PrivacyPolicyContent'
import { TermsOfUseContent } from '../../../components/legal/TermsOfUseContent'

function renderLegal(path, type, state) {
  const parsedPath = new URL(path, 'https://parentsos.test')
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    { initialEntries: [{ pathname: parsedPath.pathname, search: parsedPath.search, hash: parsedPath.hash, state }] },
    createElement(Routes, null,
      createElement(Route, { path: '*', element: createElement(LegalInformationPage, { type }) }),
    ),
  ))
}

describe('public legal-page navigation', () => {
  it('returns to the authenticated page that opened the Privacy Policy', () => {
    const markup = renderLegal('/privacy-policy', 'privacy', {
      returnTo: { pathname: '/parent/settings', search: '?section=privacy', hash: '#data' },
    })

    expect(markup).toContain('href="/parent/settings?section=privacy#data"')
    expect(markup).toContain('Back to Account Settings')
  })

  it('supports a validated return path passed by public links in a new tab', () => {
    const markup = renderLegal('/terms-of-service?returnTo=%2Fregister', 'terms')
    expect(markup).toContain('href="/register"')
    expect(markup).toContain('Back to Registration')
  })

  it('keeps legal pages public and safely falls back to Home for external return targets', () => {
    const markup = renderLegal('/privacy-policy', 'privacy', {
      returnTo: { pathname: 'https://outside.example/path' },
    })
    expect(markup).toContain('href="/"')
    expect(markup).toContain('Back to Home')
  })

  it('does not show an unapproved Terms date or a 30-day account-erasure promise', () => {
    const terms = renderLegal('/terms-of-service', 'terms')
    const privacy = renderLegal('/privacy-policy', 'privacy')

    expect(terms).not.toContain('[date]')
    expect(terms).not.toContain('Last updated:')
    expect(terms).not.toContain('within 30 days')
    expect(privacy).not.toContain('delete your account and family information within 30 days')
    expect(privacy).not.toContain('November 26, 2026')
    expect(privacy).toContain('We will respond within 30 days.')
    expect(terms).toContain('co-parent access')
    expect(privacy).toContain('Backup copies')
    expect(terms).not.toContain('Microsoft Outlook')
    expect(terms).toContain('does not currently analyze email message contents')
    expect(privacy).not.toContain('Microsoft Outlook')
    expect(privacy).toContain('does not send family-summary or marketing emails')
  })

  it.each([
    ['privacy', PrivacyPolicyContent, 'ParentsOSPrivacyPolicy', 10],
    ['terms', TermsOfUseContent, 'TermsofUse', 11],
  ])('shows exactly the %s wording used inside the app, with a topic for each part', (type, Content, title, parts) => {
    const words = (markup) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, '')
    const page = renderLegal('/legal', type)
    const article = page.slice(page.indexOf('<article>'), page.indexOf('</article>'))
    const wording = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Content)))

    expect(words(article)).toBe(`${words(wording).replace(title, '')}BacktoHome`)
    for (const [, id] of article.matchAll(/<section[^>]* id="([^"]+)"/g)) expect(page).toContain(`href="#${id}"`)
    expect(article.match(/<section/g)).toHaveLength(parts)
  })
})
