import {
  SUMMARY_FREQUENCIES,
  SUMMARY_WEEKDAYS,
  type SummaryFrequency,
  type SummaryWeekday
} from '../models/SummaryPreferences.js';

export interface SummaryPreferencesInput {
  frequency: SummaryFrequency;
  deliveryTime: string;
  timeZone: string;
  weeklyDay: SummaryWeekday | null;
  enabled: boolean;
}

export type SummaryPreferencesValidation =
  | { success: true; value: SummaryPreferencesInput }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
}

export function validateSummaryPreferencesInput(
  body: unknown
): SummaryPreferencesValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  const allowedFields = new Set([
    'frequency',
    'deliveryTime',
    'timeZone',
    'weeklyDay',
    'enabled'
  ]);
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    };
  }

  const errors: Record<string, string> = {};
  const frequency = body.frequency;
  if (
    typeof frequency !== 'string' ||
    !SUMMARY_FREQUENCIES.includes(frequency as SummaryFrequency)
  ) {
    errors.frequency = 'Must be daily or weekly.';
  }

  const deliveryTime =
    typeof body.deliveryTime === 'string' ? body.deliveryTime : '';
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(deliveryTime)) {
    errors.deliveryTime = 'Must use 24-hour HH:mm format.';
  }

  const timeZone =
    typeof body.timeZone === 'string' ? body.timeZone.trim() : '';
  if (!timeZone || timeZone.length > 64 || !isValidTimeZone(timeZone)) {
    errors.timeZone = 'Must be a valid IANA time-zone identifier.';
  }

  let weeklyDay: SummaryWeekday | null = null;
  if (frequency === 'weekly') {
    if (
      typeof body.weeklyDay !== 'string' ||
      !SUMMARY_WEEKDAYS.includes(body.weeklyDay as SummaryWeekday)
    ) {
      errors.weeklyDay = 'A valid weekday is required for weekly summaries.';
    } else {
      weeklyDay = body.weeklyDay as SummaryWeekday;
    }
  } else if (
    body.weeklyDay !== undefined &&
    body.weeklyDay !== null
  ) {
    errors.weeklyDay = 'Must be null when frequency is daily.';
  }

  if (typeof body.enabled !== 'boolean') {
    errors.enabled = 'Must be a boolean.';
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    value: {
      frequency: frequency as SummaryFrequency,
      deliveryTime,
      timeZone,
      weeklyDay,
      enabled: body.enabled as boolean
    }
  };
}
