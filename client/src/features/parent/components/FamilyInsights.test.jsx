import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { FamilyInsightsPanel } from './FamilyInsights'
import { FamilyInsightsEvent } from './FamilyInsightsEvent'

function render(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

const dashboard = {
  household: { id: 'household-1', familyMemberCount: 2 },
}

describe('Family Insights dashboard section', () => {
  it('renders a live summary and actual selected-calendar events', () => {
    const markup = render(createElement(FamilyInsightsPanel, {
      dashboard,
      calendarState: {
        status: 'events',
        events: [{
          id: 'event-1',
          summary: 'School trip',
          accountEmail: 'parent@example.test',
          connectionId: 'calendar-1',
          calendarId: 'primary',
          start: { date: '2026-12-21' },
        }],
        hasMore: false,
      },
    }))

    expect(markup).toContain('Family Insights')
    expect(markup).toContain('1 upcoming calendar event')
    expect(markup).toContain('School trip')
    expect(markup).toContain('parent@example.test')
    expect(markup).toContain('href="/parent/calendar"')
    expect(markup).toContain('Shared tasks')
    expect(markup).toContain('Unavailable')
    expect(markup).toContain('document analysis are not available')
    expect(markup).not.toContain('AI-generated')
    expect(markup).not.toContain('sample data')
  })

  it('uses the household name in the insights heading', () => {
    const markup = render(createElement(FamilyInsightsPanel, {
      dashboard: { household: { id: 'household-1', name: 'centennial', familyMemberCount: 1 } },
      calendarState: { status: 'not-connected', events: [], hasMore: false },
    }))

    expect(markup).toContain('<h2 id="family-insights-title">centennial Family Insights</h2>')
  })

  it('provides a friendly no-household and no-calendar state without fabricated activity', () => {
    const markup = render(createElement(FamilyInsightsPanel, {
      dashboard: { household: { id: null, familyMemberCount: 0 } },
      calendarState: { status: 'not-connected', events: [], hasMore: false },
    }))

    expect(markup).toContain('Create or join a household')
    expect(markup).toContain('Connect Google Calendar')
    expect(markup).toContain('Connect a Google Calendar')
    expect(markup).not.toContain('0 tasks')
    expect(markup).not.toContain('School trip')
  })

  it('shows explicit loading, empty-event, and error states', () => {
    const loading = render(createElement(FamilyInsightsPanel, {
      dashboard,
      calendarState: { status: 'loading', events: [], hasMore: false },
    }))
    const empty = render(createElement(FamilyInsightsPanel, {
      dashboard,
      calendarState: { status: 'no-events', events: [], hasMore: false },
    }))
    const error = render(createElement(FamilyInsightsPanel, {
      dashboard,
      calendarState: {
        status: 'error',
        events: [],
        hasMore: false,
        message: 'Calendar events could not be loaded right now.',
      },
      onRetry: () => {},
    }))

    expect(loading).toContain('role="status"')
    expect(loading).toContain('Checking your selected calendars')
    expect(empty).toContain('No events are scheduled in your selected calendars')
    expect(error).toContain('role="alert"')
    expect(error).toContain('Try again')
    expect(error).toContain('Your household overview is ready')
  })

  it('shows event dates and links to the matching calendar event', () => {
    const markup = render(createElement(FamilyInsightsEvent, {
      event: {
        id: 'event-2',
        summary: 'Parent-teacher meeting',
        connectionId: 'calendar-1',
        calendarId: 'primary',
        start: { dateTime: '2026-12-22T18:00:00Z' },
        end: { dateTime: '2026-12-22T19:00:00Z' },
      },
    }))

    expect(markup).toContain('Parent-teacher meeting')
    expect(markup).toContain('href="/parent/calendar"')
    expect(markup).toContain('Open Parent-teacher meeting in Calendar')
  })
})
