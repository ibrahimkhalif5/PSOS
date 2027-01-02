import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Features, FounderStory, Hero, HowItWorks } from './PublicSections'

function renderInRouter(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

describe('public landing page sections', () => {
  it('renders the approved hero message and registration route', () => {
    const markup = renderInRouter(createElement(Hero))

    expect(markup).toContain('THINKING AHEAD, LIKE A PARENT DOES.')
    expect(markup).toContain('Let us take on some of the mental load.')
    expect(markup).toContain('So you can have more peace of mind.')
    expect(markup).toContain('it updates your calendar once you confirm')
    expect(markup).toContain('href="/register"')
    expect(markup).toContain('src="/assets/parentsos-family-4.png"')
    expect(markup).toContain('href="#how-it-works"')
    expect(markup).toContain('47 updates. 4 things need you.')
    expect(markup).not.toContain('<video')
    expect(markup).not.toContain('.mp4')
  })

  it('shows the three steps and the four features, all visible without sliding', () => {
    const markup = renderInRouter(createElement(HowItWorks)) + renderInRouter(createElement(Features))

    expect(markup).toContain('id="how-it-works"')
    expect(markup).toContain('Bring everything into a <em>parent’s point of view.</em>')
    for (const title of [
      'Connect what you already use.', 'ParentsOS finds what matters.', 'You get a heads-up before it’s urgent.',
      'Thinks ahead for the whole family.', 'You’re always in control.', 'Updates for every family member.', 'Deadlines and fees, flagged early.',
    ]) expect(markup).toContain(`<h3>${title}</h3>`)
    expect(markup).toContain('More confidence about what’s coming.')
    expect(markup).not.toContain('carousel')
    expect(markup).not.toContain('<button')
  })

  it('links the founder line to the full story', () => {
    const markup = renderInRouter(createElement(FounderStory))

    expect(markup).toContain('Built by a parent, for parents.')
    expect(markup).toContain('href="/about"')
  })
})
