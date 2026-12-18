import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import CalendarPage, { CalendarEmptyState, CalendarEventDetails, CalendarEventFormDialog } from './CalendarPage'
import { findLinkedCalendarEvent } from '../services/calendarView'

function renderWithRouter(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

describe('Calendar page connection and loading states', () => {
  it('shows a loading status while authenticated calendar data is being requested', () => {
    const markup = renderWithRouter(createElement(CalendarPage))
    expect(markup).toContain('role="status"')
    expect(markup).toContain('Loading events from your selected calendars')
  })

  it('invites a user to connect Google Calendar when no connection exists', () => {
    const markup = renderWithRouter(createElement(CalendarEmptyState, { state: 'not-connected' }))
    expect(markup).toContain('No Google Calendar connected')
    expect(markup).toContain('Connect Google Calendar')
  })

  it('explains selection and reconnect empty states', () => {
    expect(renderWithRouter(createElement(CalendarEmptyState, { state: 'no-calendars' })))
      .toContain('No calendars selected')
    expect(renderWithRouter(createElement(CalendarEmptyState, { state: 'reconnect-required' })))
      .toContain('Reconnect Google Calendar')
  })

  it('does not ask for write consent again after the backend reports it is granted', () => {
    const formState = {
      mode: 'create',
      values: {
        connectionId: 'connection-1', calendarId: 'primary', title: '',
        start: '2026-12-18T10:00', end: '2026-12-18T11:00',
        timeZone: 'America/Toronto', description: '', location: '',
      },
      initialValues: {},
    }
    const calendarOptions = [{
      connectionId: 'connection-1', calendarId: 'primary', calendarName: 'Family',
      accessRole: 'writer', connection: { id: 'connection-1', email: 'parent@example.test', status: 'connected', canWriteEvents: true },
    }]
    const markup = renderWithRouter(createElement(CalendarEventFormDialog, {
      formState, calendarOptions, errors: {}, busy: false, authorizing: false,
      authorizationMessage: '', onChange: () => {}, onSubmit: () => {},
      onClose: () => {}, onAuthorizeWrite: () => {},
    }))

    expect(markup).toContain('Save')
    expect(markup).not.toContain('Allow event changes')
    expect(markup).not.toContain('additional, optional Google permission')
  })

  it('shows optional write consent only when the connected account lacks it', () => {
    const formState = {
      mode: 'create',
      values: {
        connectionId: 'connection-1', calendarId: 'primary', title: '',
        start: '2026-12-18T10:00', end: '2026-12-18T11:00',
        timeZone: 'America/Toronto', description: '', location: '',
      },
      initialValues: {},
    }
    const calendarOptions = [{
      connectionId: 'connection-1', calendarId: 'primary', calendarName: 'Family',
      accessRole: 'writer', connection: { id: 'connection-1', email: 'parent@example.test', status: 'connected', canWriteEvents: false },
    }]
    const markup = renderWithRouter(createElement(CalendarEventFormDialog, {
      formState, calendarOptions, errors: {}, busy: false, authorizing: false,
      authorizationMessage: '', onChange: () => {}, onSubmit: () => {},
      onClose: () => {}, onAuthorizeWrite: () => {},
    }))

    expect(markup).toContain('Allow event changes')
    expect(markup).toContain('Google will ask only if this account has not already granted it.')
  })

  it('offers event deletion only when write access and calendar edit permission are available', () => {
    const event = { id: 'event-1', summary: 'School meeting', calendarName: 'Family', accountEmail: 'parent@example.test' }
    const markup = renderWithRouter(createElement(CalendarEventDetails, {
      event,
      onClose: () => {},
      canWriteEvents: true,
      canEditCalendar: true,
      onEdit: () => {},
      onDelete: () => {},
      onAuthorizeWrite: () => {},
      authorizing: false,
    }))
    expect(markup).toContain('Delete event')

    const readOnlyMarkup = renderWithRouter(createElement(CalendarEventDetails, {
      event,
      onClose: () => {},
      canWriteEvents: true,
      canEditCalendar: false,
      onEdit: () => {},
      onDelete: () => {},
      onAuthorizeWrite: () => {},
      authorizing: false,
    }))
    expect(readOnlyMarkup).not.toContain('Delete event')
  })

  it('resolves a dashboard event using the backend event, connection, and calendar identifiers', () => {
    const savedEvent = { id: 'event-1', connectionId: 'connection-1', calendarId: 'primary', summary: 'School meeting' }
    expect(findLinkedCalendarEvent([savedEvent], savedEvent)).toBe(savedEvent)
    expect(findLinkedCalendarEvent([savedEvent], { ...savedEvent, connectionId: 'other-connection' })).toBeUndefined()
  })
})
