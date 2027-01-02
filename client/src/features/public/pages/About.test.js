import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import About from './About'

describe('public About page', () => {
  it('renders the editorial story, what it does, Canada statement, and registration CTA', () => {
    const markup = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(About)))

    expect(markup).toContain('Family life, with less to carry.')
    expect(markup).toContain('Our story')
    expect(markup).toContain('What it does')
    expect(markup).toContain('Made in Canada')
    expect(markup).toContain('As a working parent, I had every app and calendar I could need')
    expect(markup).toContain('Lynnette Visaya')
    expect(markup).toContain('nothing changes on your calendar until you confirm')
    expect(markup).toContain('Made in Canada, for families in Canada.')
    expect(markup).toContain('href="/register"')
    expect(markup).not.toContain('Canadian privacy law')
  })
})
