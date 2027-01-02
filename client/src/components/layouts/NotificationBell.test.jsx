import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { NotificationPanel } from './NotificationBell'

const empty = { needsYou: [], comingUp: [], news: [], incomplete: false }

function render(data, newIds = []) {
  return renderToStaticMarkup(
    createElement(MemoryRouter, null, createElement(NotificationPanel, { data, newIds })),
  )
}

describe('notification panel', () => {
  it('says there is nothing new only when everything loaded', () => {
    expect(render(empty)).toContain('No new notifications')
    const broken = render({ ...empty, incomplete: true })
    expect(broken).not.toContain('No new notifications')
    expect(broken).toContain('Try again')
  })

  it('shows a notification with its link', () => {
    const item = {
      id: 'a',
      kind: 'reconnect',
      text: ['Gmail', ' needs reconnecting'],
      detail: 'Reconnect to get new emails',
      to: '/parent/accounts',
    }
    const markup = render({ ...empty, needsYou: [item] }, ['a'])
    expect(markup).toContain('href="/parent/accounts"')
    expect(markup).toContain('Mark all as read')
    expect(markup).toContain('<b>Gmail</b> needs reconnecting')
    expect(render({ ...empty, needsYou: [item] })).not.toContain('Mark all as read')
  })
})
