import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { LegalInformationPage } from './LegalInformationPage'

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
})
