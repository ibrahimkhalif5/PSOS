import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import About from './About'

describe('public About page', () => {
  it('renders the editorial story, current capabilities, Canada statement, and registration CTA', () => {
    const markup = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(About)))

    expect(markup).toContain('Family life, with less to carry.')
    expect(markup).toContain('Our story')
    expect(markup).toContain('What it does')
    expect(markup).toContain('Made in Canada')
    expect(markup).toContain('Calendar reading is separate from optional event-write access')
    expect(markup).toContain('Automatic email understanding, deadline detection and scheduled family summaries are not active yet.')
    expect(markup).toContain('Made in Canada, for families in Canada.')
    expect(markup).toContain('href="/register"')
    expect(markup).not.toContain('Canadian privacy law')
  })
})
