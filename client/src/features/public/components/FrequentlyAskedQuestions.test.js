import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { FrequentlyAskedQuestions } from './FrequentlyAskedQuestions'
import Home from '../pages/Home'

describe('public frequently asked questions', () => {
  it('starts compact with a control to reveal the complete accessible FAQ', () => {
    const markup = renderToStaticMarkup(createElement(FrequentlyAskedQuestions))

    expect(markup).toContain('id="faq"')
    expect(markup).toContain('Browse all 10 questions')
    expect(markup).toContain('aria-controls="home-faq-list"')
    expect(markup).toContain('<div class="home-faq-list" id="home-faq-list" hidden="">')
    expect(markup).toContain('What is ParentSOS?')
    expect(markup).toContain('How do I create a ParentSOS account?')
    expect(markup).toContain('Can both parents use the same household?')
    expect(markup).toContain('How do I invite a co-parent?')
    expect(markup).toContain('Can I connect my Google Calendar?')
    expect(markup).toContain('Is connecting Gmail or Google Calendar compulsory?')
    expect(markup).toContain('What happens when I disconnect a Google account?')
    expect(markup).toContain('Can I manage my household members?')
    expect(markup).toContain('Can I delete my ParentSOS account?')
    expect(markup).toContain('Is my family information private?')
    expect(markup).toContain('Automatic email understanding, deadline detection, and scheduled summaries are not active yet.')
    expect(markup).toContain('aria-expanded="false"')
    expect(markup).toContain('aria-controls="home-faq-answer-10"')
    expect(markup.match(/class="home-faq-question"/g)).toHaveLength(10)
  })

  it('places the compact FAQ section after the founder story on the homepage', () => {
    const markup = renderToStaticMarkup(createElement(
      MemoryRouter,
      null,
      createElement(Home),
    ))

    expect(markup.indexOf('class="founder-section"')).toBeGreaterThanOrEqual(0)
    expect(markup.indexOf('id="faq"')).toBeGreaterThan(markup.indexOf('class="founder-section"'))
  })
})
