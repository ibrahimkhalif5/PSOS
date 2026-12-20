import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { Benefits, DividerBand, FeatureCarousel, Hero, HowItWorks, ProductDemo } from './PublicSections'

function renderInRouter(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

describe('public landing page sections', () => {
  it('renders the approved hero message and registration route', () => {
    const markup = renderInRouter(createElement(Hero))

    expect(markup).toContain('YOUR FAMILY&#x27;S ASSISTANT, THINKING AHEAD LIKE A PARENT')
    expect(markup).toContain('Less mental load.')
    expect(markup).toContain('More family time.')
    expect(markup).toContain('ParentSOS is being built to bring school emails, activity updates, appointments and family schedules together')
    expect(markup).not.toContain('No new app to learn. Nothing changes until you say so.')
    expect(markup).toContain('href="/register"')
    expect(markup).toContain('src="/assets/parentsos-family-4.png"')
    expect(markup).toContain('Illustrative ParentSOS family-week preview loading.')
    expect(markup).not.toContain('<video')
    expect(markup).not.toContain('.mp4')
  })

  it('shows the requested divider and connected how-it-works steps', () => {
    const markup = renderInRouter(createElement('div', null,
      createElement(DividerBand),
      createElement(HowItWorks),
    ))

    expect(markup).toContain('WHAT MATTERS THIS WEEK, CURATED FOR YOU.')
    expect(markup).toContain('From scattered details to a calmer family week.')
    expect(markup).toContain('Connect what you already use.')
    expect(markup).toContain('Find what matters.')
    expect(markup).toContain('A heads-up, not just a reminder.')
    expect(markup).toContain('scheduled summaries are not active yet')
  })

  it('labels the phone mockup as illustrative and does not simulate actions', () => {
    const markup = renderToStaticMarkup(createElement(ProductDemo))

    expect(markup).toContain('Good morning.')
    expect(markup).toContain('Your family, in sync.')
    expect(markup).toContain('Permission form')
    expect(markup).toContain('YOUR WEEK, AT A GLANCE')
    expect(markup).toContain('aria-label="Illustrative ParentSOS phone mockup"')
    expect(markup).not.toContain('Illustrative approval concept')
    expect(markup).not.toContain('Illustrative mockup · not connected to a live account')
    expect(markup).not.toContain('<button')
  })

  it('marks deadline extraction as planned rather than live', () => {
    const markup = renderToStaticMarkup(createElement(Benefits))

    expect(markup).toContain('Thinks ahead for the whole family.')
    expect(markup).toContain('You&#x27;re always in control.')
    expect(markup).toContain('Updates for every family member.')
    expect(markup).toContain('Deadlines and fees, flagged early.')
    expect(markup).toContain('PLANNED')
    expect(markup).toContain('Automatic deadline and fee detection is not active yet.')
  })

  it('renders the accessible ParentSOS feature carousel with the existing feature content', () => {
    const markup = renderInRouter(createElement(FeatureCarousel))

    expect(markup).toContain('aria-roledescription="carousel"')
    expect(markup).toContain('aria-label="Previous feature"')
    expect(markup).toContain('aria-label="Next feature"')
    expect(markup).toContain('aria-label="Go to feature 4: Your family, in sync."')
    expect(markup).toContain('Connect what you already use.')
    expect(markup).toContain('View upcoming events from selected calendars.')
    expect(markup).toContain('Your family, in sync.')
    expect(markup).toContain('Deadlines and fees, flagged early.')
    expect(markup).toContain('Automatic deadline and fee detection is not active yet.')
    expect(markup).toContain('Automatic family planning is not active yet.')
    expect(markup).toContain('Automatic email understanding and scheduled summaries are not active yet.')
    expect(markup).toContain('AUTOMATIC PLANNING NOT ACTIVE')
    expect(markup.match(/class="carousel-feature-card /g)).toHaveLength(14)
    expect(markup.match(/aria-label="[1-8] of 8:/g)).toHaveLength(14)
  })
})
