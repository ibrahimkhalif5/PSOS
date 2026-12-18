import { describe, expect, it } from 'vitest';
import {
  validateCalendarEventCreateInput,
  validateCalendarEventDeleteInput,
  validateCalendarEventUpdateInput
} from './calendarEventWrite.js';

const createInput = {
  calendarId: 'primary',
  title: 'School Parent Meeting',
  start: '2026-12-18T10:00:00-05:00',
  end: '2026-12-18T11:00:00-05:00',
  timeZone: 'America/Toronto',
  description: 'Meeting with school teacher',
  location: 'School Office'
};

describe('Calendar event write validation', () => {
  it('accepts a complete create request', () => {
    expect(validateCalendarEventCreateInput(createInput)).toEqual({
      success: true,
      value: createInput
    });
  });

  it.each([
    ['missing title', { ...createInput, title: undefined }, 'title'],
    ['invalid timestamp', { ...createInput, start: '2026-12-18T10:00' }, 'start'],
    [
      'reversed time range',
      {
        ...createInput,
        start: '2026-12-18T11:00:00-05:00',
        end: '2026-12-18T10:00:00-05:00'
      },
      'end'
    ],
    ['invalid timezone', { ...createInput, timeZone: 'Mars/Olympus' }, 'timeZone'],
    ['attendees are not allowed', { ...createInput, attendees: [] }, 'body']
  ])('rejects %s', (_description, input, field) => {
    expect(validateCalendarEventCreateInput(input)).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });

  it('accepts partial updates while rejecting an empty update', () => {
    expect(
      validateCalendarEventUpdateInput({
        calendarId: 'primary',
        title: 'Rescheduled',
        start: '2026-12-18T14:00:00-05:00',
        timeZone: 'America/Toronto'
      })
    ).toEqual({
      success: true,
      value: {
        calendarId: 'primary',
        title: 'Rescheduled',
        start: '2026-12-18T14:00:00-05:00',
        timeZone: 'America/Toronto'
      }
    });
    expect(validateCalendarEventUpdateInput({ calendarId: 'primary' })).toMatchObject({
      success: false,
      errors: { body: expect.any(String) }
    });
  });

  it('rejects timezone-only updates and malformed fields', () => {
    expect(
      validateCalendarEventUpdateInput({
        calendarId: 'primary',
        timeZone: 'America/Toronto'
      })
    ).toMatchObject({
      success: false,
      errors: { timeZone: expect.any(String), body: expect.any(String) }
    });
    expect(
      validateCalendarEventUpdateInput({
        calendarId: 'primary',
        description: 42
      })
    ).toMatchObject({
      success: false,
      errors: { description: expect.any(String) }
    });
  });

  it('requires one valid calendar ID for deletion', () => {
    expect(validateCalendarEventDeleteInput({ calendarId: 'primary' })).toEqual({
      success: true,
      value: { calendarId: 'primary' }
    });
    expect(validateCalendarEventDeleteInput({})).toMatchObject({
      success: false,
      errors: { calendarId: expect.any(String) }
    });
    expect(
      validateCalendarEventDeleteInput({
        calendarId: ['primary', 'other']
      })
    ).toMatchObject({
      success: false,
      errors: { calendarId: expect.any(String) }
    });
    expect(
      validateCalendarEventDeleteInput({
        calendarId: 'primary',
        all: true
      })
    ).toMatchObject({
      success: false,
      errors: { body: expect.any(String) }
    });
  });
});
