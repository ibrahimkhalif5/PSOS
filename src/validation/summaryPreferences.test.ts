import { describe, expect, it } from 'vitest';
import { validateSummaryPreferencesInput } from './summaryPreferences.js';

describe('summary preference validation', () => {
  it('accepts daily preferences and normalizes time-zone whitespace', () => {
    expect(
      validateSummaryPreferencesInput({
        frequency: 'daily',
        deliveryTime: '08:00',
        timeZone: ' America/Toronto ',
        weeklyDay: null,
        enabled: true
      })
    ).toEqual({
      success: true,
      value: {
        frequency: 'daily',
        deliveryTime: '08:00',
        timeZone: 'America/Toronto',
        weeklyDay: null,
        enabled: true
      }
    });
  });

  it('requires a valid weekly day and permits all weekdays', () => {
    expect(
      validateSummaryPreferencesInput({
        frequency: 'weekly',
        deliveryTime: '18:00',
        timeZone: 'America/Toronto',
        weeklyDay: 'sunday',
        enabled: true
      }).success
    ).toBe(true);

    expect(
      validateSummaryPreferencesInput({
        frequency: 'weekly',
        deliveryTime: '18:00',
        timeZone: 'America/Toronto',
        enabled: true
      })
    ).toMatchObject({
      success: false,
      errors: { weeklyDay: expect.any(String) }
    });
  });

  it('rejects invalid time, time zone, frequency, and unexpected fields', () => {
    const result = validateSummaryPreferencesInput({
      frequency: 'monthly',
      deliveryTime: '25:60',
      timeZone: 'Mars/Olympus',
      weeklyDay: 'monday',
      enabled: 'yes'
    });

    expect(result).toMatchObject({
      success: false,
      errors: {
        frequency: expect.any(String),
        deliveryTime: expect.any(String),
        timeZone: expect.any(String),
        enabled: expect.any(String)
      }
    });

    expect(
      validateSummaryPreferencesInput({
        frequency: 'daily',
        deliveryTime: '08:00',
        timeZone: 'America/Toronto',
        weeklyDay: null,
        enabled: true,
        userId: 'client-controlled'
      })
    ).toMatchObject({
      success: false,
      errors: { body: expect.any(String) }
    });
  });

  it('does not accept a weekly day for daily summaries', () => {
    expect(
      validateSummaryPreferencesInput({
        frequency: 'daily',
        deliveryTime: '08:00',
        timeZone: 'America/Toronto',
        weeklyDay: 'sunday',
        enabled: true
      })
    ).toMatchObject({
      success: false,
      errors: { weeklyDay: expect.any(String) }
    });
  });
});
