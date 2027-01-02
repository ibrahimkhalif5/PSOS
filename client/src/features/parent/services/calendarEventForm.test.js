import { describe, expect, it } from 'vitest'
import {
  createCalendarEventFormValues,
  formatDateTimeLocal,
  getBrowserTimeZone,
  getCalendarApiErrorMessage,
  getCalendarPageState,
  getCalendarWritePermissionState,
  isValidTimeZone,
  toRfc3339DateTime,
  validateCalendarEventForm,
} from './calendarEventForm'

const baseForm = {
  calendarId: 'primary',
  title: 'School meeting',
  start: '2026-12-18T10:00',
  end: '2026-12-18T11:00',
  timeZone: 'America/Toronto',
  description: 'Meet with the teacher',
  location: 'School office',
  updateDescription: false,
  updateLocation: false,
}

describe('Calendar event form contracts', () => {
  it('formats and validates an event in the requested IANA time zone', () => {
    expect(isValidTimeZone('America/Toronto')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus')).toBe(false)
    expect(toRfc3339DateTime(baseForm.start, baseForm.timeZone)).toBe('2026-12-18T10:00:00-05:00')
    expect(formatDateTimeLocal('2026-12-18T15:00:00Z', 'America/Toronto')).toBe('2026-12-18T10:00')
    expect(getBrowserTimeZone()).toBeTruthy()

    const result = validateCalendarEventForm(baseForm)
    expect(result).toEqual({
      valid: true,
      errors: {},
      payload: {
        calendarId: 'primary',
        title: 'School meeting',
        start: '2026-12-18T10:00:00-05:00',
        end: '2026-12-18T11:00:00-05:00',
        timeZone: 'America/Toronto',
        description: 'Meet with the teacher',
        location: 'School office',
      },
    })
  })

  it('prepopulates the selected date and slot when creating from the calendar grid', () => {
    const values = createCalendarEventFormValues({
      calendarId: 'primary',
      timeZone: 'America/Toronto',
      startAt: { date: new Date(2026, 11, 18), minute: 10 * 60 + 30 },
    })
    expect(values.start).toBe('2026-12-18T10:30')
    expect(values.end).toBe('2026-12-18T11:30')
  })

  it('rejects invalid time ranges, timezone, title, and optional text limits', () => {
    expect(validateCalendarEventForm({ ...baseForm, end: '2026-12-18T09:00' }).errors.end).toContain('later')
    expect(validateCalendarEventForm({ ...baseForm, timeZone: 'Mars/Olympus' }).errors.timeZone).toBeTruthy()
    expect(validateCalendarEventForm({ ...baseForm, title: ' '.repeat(2) }).errors.title).toBeTruthy()
    expect(validateCalendarEventForm({ ...baseForm, description: 'x'.repeat(8193) }).errors.description).toBeTruthy()
    expect(validateCalendarEventForm({ ...baseForm, location: 'x'.repeat(501) }).errors.location).toBeTruthy()
    expect(toRfc3339DateTime('2026-03-08T02:30', 'America/Toronto')).toBe('')
  })

  it('patches only changed values so unreturned description and location remain untouched', () => {
    const event = {
      id: 'event-1', summary: 'School meeting', calendarId: 'primary',
      start: { dateTime: '2026-12-18T15:00:00Z', timeZone: 'America/Toronto' },
      end: { dateTime: '2026-12-18T16:00:00Z', timeZone: 'America/Toronto' },
    }
    const initialValues = createCalendarEventFormValues({ event })
    const titleOnly = validateCalendarEventForm({ ...initialValues, title: 'New title' }, { mode: 'update', initialValues })
    expect(titleOnly).toEqual({ valid: true, errors: {}, payload: { calendarId: 'primary', title: 'New title' } })

    const descriptionEdit = validateCalendarEventForm(
      { ...initialValues, updateDescription: true, description: '' },
      { mode: 'update', initialValues },
    )
    expect(descriptionEdit.payload).toEqual({ calendarId: 'primary', description: '' })
    expect(validateCalendarEventForm(initialValues, { mode: 'update', initialValues }).errors.form).toBeTruthy()
  })

  it('tracks connection and empty-calendar states without inventing API data', () => {
    expect(getCalendarPageState([])).toBe('not-connected')
    expect(getCalendarPageState([{ status: 'reconnect_required', selectedCalendarIds: ['primary'] }])).toBe('reconnect-required')
    expect(getCalendarPageState([{ status: 'connected', selectedCalendarIds: [] }])).toBe('no-calendars')
    expect(getCalendarPageState([{ status: 'connected', selectedCalendarIds: ['primary'] }])).toBe('events')
  })

  it('only requests write consent when the connected account has not already granted it', () => {
    expect(getCalendarWritePermissionState({ status: 'connected', canWriteEvents: true })).toBe('authorized')
    expect(getCalendarWritePermissionState({ status: 'connected', canWriteEvents: false })).toBe('needs-authorization')
    expect(getCalendarWritePermissionState({ status: 'reconnect_required', canWriteEvents: false })).toBe('reconnect-required')
  })

  it('explains backend validation, permission, and session errors inline', () => {
    expect(getCalendarApiErrorMessage({ code: 'CALENDAR_WRITE_AUTHORIZATION_REQUIRED' })).toContain('Allow ParentsOS to update your calendar first')
    expect(getCalendarApiErrorMessage({ status: 401 })).toContain('session expired')
    expect(getCalendarApiErrorMessage({ code: 'CALENDAR_EVENT_TIME_INVALID' })).toContain('start and end')
  })
})
