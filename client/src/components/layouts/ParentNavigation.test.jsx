import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import ParentLayout from './ParentLayout'

const expectedNavigation = [
  ['Home', '/parent/dashboard'],
  ['My Calendar', '/parent/calendar'],
  ['Action Centre', '/parent/actions'],
  ['My Family', '/parent/family'],
  ['Connected Accounts', '/parent/accounts'],
  ['Sources', '/parent/sources'],
  ['AI Analysis', '/parent/ai-analysis'],
  ['Preferences', '/parent/preferences'],
  ['Account Settings', '/parent/settings'],
]

function renderAtPath(path) {
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    { initialEntries: [path] },
    createElement(ParentLayout),
  ))
}

function getNavigationMarkup(markup) {
  return markup.split('<nav aria-label="Parent navigation links">')[1].split('</nav>')[0]
}

describe('parent sidebar navigation', () => {
  it('renders the requested labels once in the expected destination order', () => {
    const markup = renderAtPath('/parent/dashboard')
    const navMarkup = getNavigationMarkup(markup)
    const links = [...navMarkup.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)]
    const labels = [...navMarkup.matchAll(/<span>(.*?)<\/span>/g)]
      .map(([, label]) => label.replaceAll('&amp;', '&'))

    expect(links.map(([, href]) => href)).toEqual(expectedNavigation.map(([, href]) => href))
    expect(labels).toEqual(expectedNavigation.map(([label]) => label))
    expect(navMarkup.indexOf('<span>AI Analysis</span>'))
      .toBeGreaterThan(navMarkup.indexOf('<span>Sources</span>'))
    expect(navMarkup).toContain('aria-label="Action Centre: Everything that needs your attention, for the whole family, in one place."')
    expect(navMarkup).toContain('aria-label="AI Analysis: AI document analysis is not available in this version."')
  })

  it.each(expectedNavigation)('marks only %s active at %s', (label, path) => {
    const markup = renderAtPath(path)
    const navMarkup = getNavigationMarkup(markup)
    const anchor = [...navMarkup.matchAll(/<a\b[\s\S]*?<\/a>/g)]
      .map(([html]) => html)
      .find((html) => html.includes(`href="${path}"`))

    expect(anchor, `${label} navigation link`).toContain('is-active')
    expect(anchor).toContain('aria-current="page"')
    expect((navMarkup.match(/class="parent-nav-link is-active"/g) || [])).toHaveLength(1)
  })

  it('keeps the existing responsive navigation controls and sign-out action', () => {
    const markup = renderAtPath('/parent/dashboard')

    expect(markup).toContain('aria-controls="parent-sidebar-navigation"')
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).toContain('aria-label="Close navigation"')
    expect(markup).toContain('class="parent-signout"')
    expect(markup.match(/<a[^>]*parent-mobile-logo[^>]*>/)[0]).toContain('href="/parent/dashboard"')
  })

  it('opens both legal documents from footer buttons without policy-route navigation', () => {
    const markup = renderAtPath('/parent/dashboard')
    const footer = markup.slice(markup.indexOf('<footer class="parent-content-footer">'))

    expect(footer).toContain('aria-haspopup="dialog"')
    expect(footer).toContain('Privacy Policy')
    expect(footer).toContain('Terms of Use')
    expect(footer).not.toContain('href="/privacy-policy"')
    expect(footer).not.toContain('href="/terms-of-service"')
    expect(markup).toContain('aria-current="page"')
  })

  it('keeps the side menu free of the old family privacy card', () => {
    const markup = renderAtPath('/parent/dashboard')

    expect(markup).not.toContain('Your Family Space')
    expect(markup).not.toContain('Your household is protected')
    expect(markup).not.toContain('Your household information is available to authorized family members.')
    expect(markup).not.toContain('parent-sidebar-note')
    expect(markup).not.toContain('Manage family access')
  })
})
