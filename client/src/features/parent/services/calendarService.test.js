import { beforeEach, describe, expect, it, vi } from 'vitest'

const { apiRequestMock, apiUrlMock } = vi.hoisted(() => ({
  apiRequestMock: vi.fn(),
  apiUrlMock: vi.fn((path) => `https://api.parentsos.test${path}`),
}))

vi.mock('../../../services/apiClient', () => ({
  apiRequest: apiRequestMock,
  apiUrl: apiUrlMock,
  jsonBody: (value) => JSON.stringify(value),
}))

import {
  createCalendarEvent,
  deleteCalendarEvent,
  disconnectCalendar,
  getCalendarAuthorizationUrl,
  getCalendarEvents,
  getCalendarWriteAuthorizationUrl,
  getSelectedCalendarIds,
  listAvailableCalendars,
  listCalendarConnections,
  saveSelectedCalendarIds,
  updateCalendarEvent,
} from './calendarService'

describe('Google Calendar API client contracts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the backend read and incremental-write OAuth routes', () => {
    expect(getCalendarAuthorizationUrl()).toBe('https://api.parentsos.test/api/integrations/calendar/authorize')
    expect(getCalendarWriteAuthorizationUrl('connection/one')).toBe('https://api.parentsos.test/api/integrations/calendar/connections/connection%2Fone/authorize-write')
  })

  it('retrieves current-user connections, calendars, and selection through apiRequest', async () => {
    apiRequestMock
      .mockResolvedValueOnce({ data: { connections: [{ id: 'c1' }] } })
      .mockResolvedValueOnce({ data: { calendars: [{ id: 'primary' }] } })
      .mockResolvedValueOnce({ data: { calendarIds: ['primary'] } })
      .mockResolvedValueOnce({ data: { calendarIds: ['primary'] } })

    await expect(listCalendarConnections()).resolves.toEqual([{ id: 'c1' }])
    await expect(listAvailableCalendars('c/1')).resolves.toEqual([{ id: 'primary' }])
    await expect(getSelectedCalendarIds('c/1')).resolves.toEqual(['primary'])
    await expect(saveSelectedCalendarIds('c/1', ['primary'])).resolves.toEqual(['primary'])

    expect(apiRequestMock.mock.calls).toEqual([
      ['/api/integrations/calendar/connections'],
      ['/api/integrations/calendar/connections/c%2F1/calendars'],
      ['/api/integrations/calendar/connections/c%2F1/selected-calendars'],
      ['/api/integrations/calendar/connections/c%2F1/selected-calendars', { method: 'PUT', body: '{"calendarIds":["primary"]}' }],
    ])
  })

  it('encodes event query options and passes through the event page', async () => {
    const page = { events: [{ id: 'e1' }], nextPageToken: 'next' }
    apiRequestMock.mockResolvedValue({ data: page })

    await expect(getCalendarEvents('c1', 'family & school', {
      maxResults: 25,
      pageToken: 'next token',
      timeMin: '2026-12-01T00:00:00Z',
      timeMax: '2027-01-01T00:00:00Z',
    })).resolves.toEqual(page)

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/integrations/calendar/connections/c1/events?calendarId=family+%26+school&maxResults=25&pageToken=next+token&timeMin=2026-12-01T00%3A00%3A00Z&timeMax=2027-01-01T00%3A00%3A00Z',
    )
  })

  it('creates and patches only to the backend event routes with the supplied payload', async () => {
    const createPayload = {
      calendarId: 'primary', title: 'Meeting', start: '2026-12-18T10:00:00-05:00',
      end: '2026-12-18T11:00:00-05:00', timeZone: 'America/Toronto',
    }
    const patchPayload = { calendarId: 'primary', title: 'Updated meeting' }
    apiRequestMock
      .mockResolvedValueOnce({ data: { event: { id: 'new-event' } } })
      .mockResolvedValueOnce({ data: { event: { id: 'event/1', summary: 'Updated meeting' } } })

    await expect(createCalendarEvent('c1', createPayload)).resolves.toEqual({ id: 'new-event' })
    await expect(updateCalendarEvent('c1', 'event/1', patchPayload)).resolves.toEqual({ id: 'event/1', summary: 'Updated meeting' })

    expect(apiRequestMock).toHaveBeenNthCalledWith(1,
      '/api/integrations/calendar/connections/c1/events',
      { method: 'POST', body: JSON.stringify(createPayload) },
    )
    expect(apiRequestMock).toHaveBeenNthCalledWith(2,
      '/api/integrations/calendar/connections/c1/events/event%2F1',
      { method: 'PATCH', body: JSON.stringify(patchPayload) },
    )
  })

  it('deletes an event using its owning connection, encoded event id, and calendar id', async () => {
    apiRequestMock.mockResolvedValue(undefined)

    await expect(deleteCalendarEvent('c/1', 'event/1', 'family & school')).resolves.toBeUndefined()

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/api/integrations/calendar/connections/c%2F1/events/event%2F1?calendarId=family+%26+school',
      { method: 'DELETE' },
    )
  })

  it('disconnects and preserves API authorization failures for the UI', async () => {
    const unauthorized = Object.assign(new Error('Sign in again'), { status: 401, code: 'UNAUTHENTICATED' })
    apiRequestMock.mockRejectedValueOnce(unauthorized).mockResolvedValueOnce(undefined)

    await expect(getCalendarEvents('c1', 'primary')).rejects.toBe(unauthorized)
    await expect(disconnectCalendar('c1')).resolves.toBeUndefined()
    expect(apiRequestMock).toHaveBeenLastCalledWith(
      '/api/integrations/calendar/connections/c1',
      { method: 'DELETE' },
    )
  })
})
