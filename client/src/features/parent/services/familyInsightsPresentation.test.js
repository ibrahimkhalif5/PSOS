import { describe, expect, it } from 'vitest'
import {
  formatFamilyInsightsEventDate,
  formatFamilyInsightsEventTime,
  getFamilyInsightsActions,
  getFamilyInsightsMetrics,
  getFamilyInsightsSummary,
} from './familyInsightsPresentation'

const householdDashboard = {
  household: { id: 'household-1', familyMemberCount: 2 },
}

describe('Family Insights presentation', () => {
  it('summarizes only the events and household counts supplied by the APIs', () => {
    const summary = getFamilyInsightsSummary(householdDashboard, {
      status: 'events',
      events: [{ id: 'event-1' }, { id: 'event-2' }],
      hasMore: false,
    })

    expect(summary).toContain('2 upcoming calendar events')
    expect(summary).toContain('2 family profiles')
  })

  it('uses friendly empty states for no household and no calendar data', () => {
    expect(getFamilyInsightsSummary(
      { household: { id: null, familyMemberCount: 0 } },
      { status: 'not-connected', events: [], hasMore: false },
    )).toContain('Create or join a household')
    expect(getFamilyInsightsSummary(householdDashboard, {
      status: 'no-events',
      events: [],
      hasMore: false,
    })).toContain('No events are scheduled')
    expect(getFamilyInsightsSummary(householdDashboard, {
      status: 'no-calendars',
      events: [],
      hasMore: false,
    })).toContain('Choose a calendar')
  })

  it('keeps household context available if calendar loading fails', () => {
    expect(getFamilyInsightsSummary(householdDashboard, {
      status: 'error',
      events: [],
      hasMore: false,
    })).toContain('Your household overview is ready')
  })

  it('shows no fabricated task counts when the task API is unavailable', () => {
    const metrics = getFamilyInsightsMetrics(householdDashboard, {
      status: 'events',
      events: [{ id: 'event-1' }],
      hasMore: false,
    })
    expect(metrics).toContainEqual({
      id: 'tasks',
      label: 'Shared tasks',
      value: 'Unavailable',
      detail: 'Action Center is not available yet',
    })
  })

  it('formats timed calendar events using the event-provided timezone when present', () => {
    const event = {
      start: {
        dateTime: '2026-12-22T02:00:00.000Z',
        timeZone: 'America/Toronto',
      },
      end: {
        dateTime: '2026-12-22T03:00:00.000Z',
        timeZone: 'America/Toronto',
      },
    }

    expect(formatFamilyInsightsEventDate(event)).toBe(
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'America/Toronto',
      }).format(new Date(event.start.dateTime))
    )
    expect(formatFamilyInsightsEventTime(event)).toBe(
      `${new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'America/Toronto',
      }).format(new Date(event.start.dateTime))} - ${new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'America/Toronto',
      }).format(new Date(event.end.dateTime))}`
    )
  })

  it('suggests only navigation actions supported by the current household/calendar state', () => {
    expect(getFamilyInsightsActions(
      { household: { id: null, familyMemberCount: 0 } },
      { status: 'not-connected', events: [], hasMore: false },
    )).toEqual([
      expect.objectContaining({ title: 'Create or join a household', to: '/parent/family' }),
      expect.objectContaining({ title: 'Connect Google Calendar', to: '/parent/accounts' }),
    ])
    expect(getFamilyInsightsActions(
      householdDashboard,
      { status: 'events', events: [{ id: 'event-1' }], hasMore: false },
    )).toEqual([
      expect.objectContaining({ title: 'Review your calendar', to: '/parent/calendar' }),
    ])
  })
})
