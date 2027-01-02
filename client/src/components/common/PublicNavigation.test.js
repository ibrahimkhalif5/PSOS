import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Footer } from './Footer'
import { Navbar } from './Navbar'

describe('public navigation and footer', () => {
  it('uses the existing registration route for the public CTA and retains About Us', () => {
    const markup = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Navbar)))

    expect(markup).toContain('About Us')
    expect(markup).toContain('href="/questions"')
    expect(markup).toContain('href="/login"')
    expect(markup).toContain('href="/register"')
    expect(markup).toContain('Let&#x27;s get started')
  })

  it('renders the approved copyright line and public legal links without a platform badge', () => {
    const markup = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Footer)))

    expect(markup).toContain('© 2026 ParentSOS Inc. Made in Canada.')
    expect(markup).toContain('Privacy Policy')
    expect(markup).toContain('Terms of Use')
    expect(markup).toContain('About Us')
    expect(markup).toContain('href="/questions"')
    expect(markup.toLowerCase()).not.toContain('powered by netlify')
  })
})
