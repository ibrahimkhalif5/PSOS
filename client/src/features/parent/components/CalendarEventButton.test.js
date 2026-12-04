import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { CalendarEventButton } from './CalendarEventButton'

describe('CalendarEventButton', () => {
  it('renders an accessible, colored event title and local time', () => {
    const event = {
      id: 'event-1',
      summary: 'School meeting',
      calendarId: 'family-calendar',
      start: { dateTime: '2026-06-10T10:30:00-04:00' },
      end: { dateTime: '2026-06-10T11:30:00-04:00' },
    }
    const markup = renderToStaticMarkup(createElement(CalendarEventButton, { event, onClick: vi.fn() }))

    expect(markup).toContain('School meeting')
    expect(markup).toContain('aria-label=')
    expect(markup).toContain('family-calendar-event color-')
    expect(markup).toContain('<small>')
  })
})
