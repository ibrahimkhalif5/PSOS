import { describe, expect, it, vi } from 'vitest'
import {
  FAMILY_INSIGHTS_PAGE_SIZE,
  FAMILY_INSIGHTS_WINDOW_DAYS,
  loadFamilyInsightsCalendar,
} from './familyInsightsCalendar'

const now = new Date('2026-12-20T12:00:00.000Z')
const connection = {
  id: 'calendar-connection',
  email: 'parent@example.test',
  status: 'connected',
  selectedCalendarIds: ['primary'],
  canWriteEvents: false,
}

describe('Family Insights calendar data', () => {
  it('uses the signed-in user’s connected and selected calendars for a seven-day window', async () => {
    const listConnections = vi.fn().mockResolvedValue([connection])
    const getEvents = vi.fn().mockResolvedValue({
      events: [
        {
          id: 'later',
          summary: 'School meeting',
          start: { dateTime: '2026-12-22T18:00:00Z' },
        },
        {
          id: 'cancelled',
          summary: 'Cancelled event',
          status: 'cancelled',
          start: { dateTime: '2026-12-21T18:00:00Z' },
        },
        {
          id: 'earlier',
          summary: 'School trip',
          start: { date: '2026-12-21' },
        },
      ],
      nextPageToken: 'more-events',
    })

    const result = await loadFamilyInsightsCalendar({
      listConnections,
      getEvents,
      now,
    })

    expect(listConnections).toHaveBeenCalledOnce()
    expect(getEvents).toHaveBeenCalledWith(
      connection.id,
      'primary',
      {
        maxResults: FAMILY_INSIGHTS_PAGE_SIZE,
        timeMin: now.toISOString(),
        timeMax: new Date(
          now.getTime() + FAMILY_INSIGHTS_WINDOW_DAYS * 24 * 60 * 60 * 1000,
        ).toISOString(),
      },
    )
    expect(result.status).toBe('events')
    expect(result.hasMore).toBe(true)
    expect(result.events.map(({ id }) => id)).toEqual(['earlier', 'later'])
    expect(result.events[0]).toMatchObject({
      connectionId: connection.id,
      calendarId: 'primary',
      accountEmail: connection.email,
      canWriteEvents: false,
    })
  })

  it('returns an explicit unconnected state without requesting events', async () => {
    const getEvents = vi.fn()
    await expect(loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([]),
      getEvents,
      now,
    })).resolves.toEqual({
      status: 'not-connected',
      events: [],
      hasMore: false,
    })
    expect(getEvents).not.toHaveBeenCalled()
  })

  it('distinguishes reconnect and missing-calendar-selection states', async () => {
    await expect(loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([
        { ...connection, status: 'reconnect_required' },
      ]),
      getEvents: vi.fn(),
      now,
    })).resolves.toMatchObject({ status: 'reconnect-required', events: [] })

    const getEvents = vi.fn()
    await expect(loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([
        { ...connection, selectedCalendarIds: [] },
      ]),
      getEvents,
      now,
    })).resolves.toMatchObject({ status: 'no-calendars', events: [] })
    expect(getEvents).not.toHaveBeenCalled()
  })

  it('returns a truthful empty state when the selected calendars have no events', async () => {
    await expect(loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([connection]),
      getEvents: vi.fn().mockResolvedValue({ events: [] }),
      now,
    })).resolves.toMatchObject({
      status: 'no-events',
      events: [],
      hasMore: false,
    })
  })

  it('keeps returned events and marks partial provider failures without inventing results', async () => {
    const secondConnection = {
      ...connection,
      id: 'another-calendar',
      selectedCalendarIds: ['secondary'],
    }
    const getEvents = vi.fn()
      .mockResolvedValueOnce({
        events: [{
          id: 'actual-event',
          summary: 'Dentist appointment',
          start: { dateTime: '2026-12-23T09:00:00Z' },
        }],
      })
      .mockRejectedValueOnce(new Error('calendar provider error'))

    const result = await loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([connection, secondConnection]),
      getEvents,
      now,
    })

    expect(result.status).toBe('events')
    expect(result.events.map(({ summary }) => summary)).toEqual(['Dentist appointment'])
    expect(result.hasMore).toBe(true)
    expect(result.message).toBe('Some selected calendars could not be loaded.')
  })

  it('does not expose provider details when all event requests fail', async () => {
    const result = await loadFamilyInsightsCalendar({
      listConnections: vi.fn().mockResolvedValue([connection]),
      getEvents: vi.fn().mockRejectedValue(new Error('private provider response')),
      now,
    })

    expect(result.status).toBe('error')
    expect(result.events).toEqual([])
    expect(result.message).not.toContain('private provider response')
  })
})
