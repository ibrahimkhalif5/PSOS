import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import Home from '../pages/Home'
import Questions from '../pages/Questions'

const render = (page) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(page)))

describe('public frequently asked questions', () => {
  it('shows every question once on its own page, in four linked groups', () => {
    const markup = render(Questions)

    for (const question of [
      'What is ParentsOS?', 'How do I create a ParentsOS account?', 'Can both parents use the same household?', 'How do I invite a co-parent?',
      'Can I connect my Google Calendar?', 'Is connecting Gmail or Google Calendar compulsory?', 'What happens when I disconnect a Google account?',
      'Can I manage my household members?', 'Can I delete my ParentsOS account?', 'Is my family information private?',
    ]) expect(markup.split(`<span>${question}</span>`)).toHaveLength(2)
    expect(markup.match(/<details/g)).toHaveLength(10)
    expect(markup.match(/<details open=""/g)).toHaveLength(1)
    for (const id of ['getting-started', 'household', 'connections', 'privacy']) {
      expect(markup).toContain(`href="#${id}"`)
      expect(markup).toContain(`id="${id}"`)
    }
    expect(markup).toContain('ParentsOS connects the email and calendars you already use')
  })

  it('shows four questions after the founder story on the homepage and links to the rest', () => {
    const markup = render(Home)

    expect(markup.indexOf('class="founder-section"')).toBeGreaterThanOrEqual(0)
    expect(markup.indexOf('id="faq"')).toBeGreaterThan(markup.indexOf('class="founder-section"'))
    expect(markup.match(/<details/g)).toHaveLength(4)
    expect(markup).toContain('See all 10 questions')
    expect(markup).toContain('href="/questions"')
  })
})
