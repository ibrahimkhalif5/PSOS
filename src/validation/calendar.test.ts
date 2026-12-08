import { describe, expect, it } from 'vitest';
import {
  validateCalendarEventLimit,
  validateCalendarEventsQuery,
  validateSelectedCalendarsInput
} from './calendar.js';

describe('Calendar request validation', () => {
  it('accepts distinct selected IDs and permits clearing the selection', () => {
    expect(
      validateSelectedCalendarsInput({ calendarIds: [' primary ', 'work'] })
    ).toEqual({ success: true, value: ['primary', 'work'] });
    expect(validateSelectedCalendarsInput({ calendarIds: [] })).toEqual({
      success: true,
      value: []
    });
  });

  it('rejects unknown fields, duplicates, and malformed IDs', () => {
    expect(
      validateSelectedCalendarsInput({
        calendarIds: ['primary', 'primary'],
        userId: 'not-trusted'
      }).success
    ).toBe(false);
    expect(
      validateSelectedCalendarsInput({ calendarIds: [''] }).success
    ).toBe(false);
  });

  it('defaults the page size and accepts bounded integer sizes', () => {
    expect(validateCalendarEventLimit(undefined)).toBe(10);
    expect(validateCalendarEventLimit('1')).toBe(1);
    expect(validateCalendarEventLimit('10')).toBe(10);
    expect(validateCalendarEventLimit('100')).toBe(100);
    expect(validateCalendarEventLimit('101')).toBeUndefined();
    expect(validateCalendarEventLimit('0')).toBeUndefined();
    expect(validateCalendarEventLimit('10.5')).toBeUndefined();
    expect(validateCalendarEventLimit(['2'])).toBeUndefined();
  });

  it('validates continuation and date-range query values', () => {
    expect(
      validateCalendarEventsQuery({
        calendarId: ' primary ',
        maxResults: '25',
        pageToken: 'next-page',
        timeMin: '2026-12-01T00:00:00Z',
        timeMax: '2027-01-01T00:00:00Z'
      })
    ).toEqual({
      success: true,
      value: {
        calendarId: 'primary',
        maxResults: 25,
        pageToken: 'next-page',
        timeMin: '2026-12-01T00:00:00Z',
        timeMax: '2027-01-01T00:00:00Z'
      }
    });
  });

  it('defaults to upcoming events when no range is supplied', () => {
    const result = validateCalendarEventsQuery({ calendarId: 'primary' });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.value.maxResults).toBe(10);
      expect(Date.parse(result.value.timeMin)).not.toBeNaN();
      expect(result.value.timeMax).toBeUndefined();
    }
  });

  it.each([
    ['missing calendar ID', { maxResults: '10' }, 'calendarId'],
    ['excessive page size', { calendarId: 'primary', maxResults: '101' }, 'maxResults'],
    ['empty continuation token', { calendarId: 'primary', pageToken: '' }, 'pageToken'],
    ['invalid date format', { calendarId: 'primary', timeMin: '2026-12-01' }, 'timeMin'],
    [
      'invalid calendar date',
      { calendarId: 'primary', timeMin: '2026-02-30T00:00:00Z' },
      'timeMin'
    ],
    [
      'reversed date range',
      {
        calendarId: 'primary',
        timeMin: '2026-12-02T00:00:00Z',
        timeMax: '2026-12-01T00:00:00Z'
      },
      'timeMax'
    ]
  ])('rejects %s', (_description, input, field) => {
    expect(validateCalendarEventsQuery(input)).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });
});
