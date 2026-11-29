import { describe, expect, it } from 'vitest';
import {
  validateCalendarEventLimit,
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

  it('defaults the event limit and caps valid requests at ten', () => {
    expect(validateCalendarEventLimit(undefined)).toBe(10);
    expect(validateCalendarEventLimit('1')).toBe(1);
    expect(validateCalendarEventLimit('10')).toBe(10);
    expect(validateCalendarEventLimit('11')).toBeUndefined();
    expect(validateCalendarEventLimit(['2'])).toBeUndefined();
  });
});
