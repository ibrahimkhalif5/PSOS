import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import ParentLayout from './ParentLayout'

describe('ParentLayout navigation markup', () => {
  it('renders the mobile logo as one dashboard link, not nested anchors', () => {
    const markup = renderToStaticMarkup(createElement(
      MemoryRouter,
      { initialEntries: ['/parent/dashboard'] },
      createElement(ParentLayout),
    ))

    expect(markup).toMatch(/<a class="brand parent-mobile-logo"[^>]*href="\/parent\/dashboard"/)
    expect(markup).not.toContain('<a class="parent-mobile-logo"><a')
  })
})
