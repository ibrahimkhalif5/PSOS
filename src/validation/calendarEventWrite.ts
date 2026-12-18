import { isValidCalendarDateTime } from './calendar.js';

export interface CalendarEventCreateInput {
  calendarId: string;
  title: string;
  start: string;
  end: string;
  timeZone: string;
  description?: string;
  location?: string;
}

export interface CalendarEventUpdateInput {
  calendarId: string;
  title?: string;
  start?: string;
  end?: string;
  timeZone?: string;
  description?: string;
  location?: string;
}

export interface CalendarEventDeleteInput {
  calendarId: string;
}

export type CalendarEventInputValidation<T> =
  | { success: true; value: T }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function validateCalendarId(
  body: Record<string, unknown>,
  errors: Record<string, string>
): string {
  const calendarId =
    typeof body.calendarId === 'string' ? body.calendarId.trim() : '';
  if (
    !calendarId ||
    calendarId.length > 255 ||
    /[\u0000-\u001f\u007f]/.test(calendarId)
  ) {
    errors.calendarId = 'A valid selected calendarId is required.';
  }
  return calendarId;
}

function validateOptionalText(
  body: Record<string, unknown>,
  field: 'description' | 'location',
  maxLength: number,
  errors: Record<string, string>
): string | undefined {
  const value = body[field];
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.length > maxLength ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  ) {
    errors[field] = `Must be a string no longer than ${maxLength} characters.`;
    return undefined;
  }
  return value;
}

function validateTime(
  body: Record<string, unknown>,
  field: 'start' | 'end',
  errors: Record<string, string>
): string | undefined {
  const value = body[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !isValidCalendarDateTime(value)) {
    errors[field] = 'Must be a valid RFC3339 date-time with a UTC offset.';
    return undefined;
  }
  return value;
}

function validateTimeZone(
  body: Record<string, unknown>,
  errors: Record<string, string>
): string | undefined {
  const value = body.timeZone;
  if (value === undefined) return undefined;
  if (
    typeof value !== 'string' ||
    value.trim() !== value ||
    value.length > 100 ||
    !validTimeZone(value)
  ) {
    errors.timeZone = 'Must be a valid IANA time zone.';
    return undefined;
  }
  return value;
}

function validateTitle(
  body: Record<string, unknown>,
  errors: Record<string, string>,
  required: boolean
): string | undefined {
  const value = body.title;
  if (value === undefined && !required) return undefined;
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim() !== value ||
    value.length > 200
  ) {
    errors.title = 'Must be a non-empty string no longer than 200 characters.';
    return undefined;
  }
  return value;
}

function hasUnexpectedFields(
  body: Record<string, unknown>,
  fields: ReadonlySet<string>,
  errors: Record<string, string>
): void {
  if (Object.keys(body).some((field) => !fields.has(field))) {
    errors.body = 'Unexpected event fields are not allowed.';
  }
}

export function validateCalendarEventCreateInput(
  input: unknown
): CalendarEventInputValidation<CalendarEventCreateInput> {
  if (!isRecord(input)) {
    return { success: false, errors: { body: 'Request body must be an object.' } };
  }

  const errors: Record<string, string> = {};
  hasUnexpectedFields(
    input,
    new Set([
      'calendarId',
      'title',
      'start',
      'end',
      'timeZone',
      'description',
      'location'
    ]),
    errors
  );
  const calendarId = validateCalendarId(input, errors);
  const title = validateTitle(input, errors, true);
  const start = validateTime(input, 'start', errors);
  const end = validateTime(input, 'end', errors);
  const timeZone = validateTimeZone(input, errors);
  const description = validateOptionalText(input, 'description', 8_192, errors);
  const location = validateOptionalText(input, 'location', 500, errors);

  if (start && end && Date.parse(start) >= Date.parse(end)) {
    errors.end = 'Must be later than start.';
  }
  if (!timeZone) errors.timeZone = 'A valid IANA timeZone is required.';
  if (Object.keys(errors).length > 0 || !title || !start || !end || !timeZone) {
    return { success: false, errors };
  }

  return {
    success: true,
    value: {
      calendarId,
      title,
      start,
      end,
      timeZone,
      ...(description === undefined ? {} : { description }),
      ...(location === undefined ? {} : { location })
    }
  };
}

export function validateCalendarEventUpdateInput(
  input: unknown
): CalendarEventInputValidation<CalendarEventUpdateInput> {
  if (!isRecord(input)) {
    return { success: false, errors: { body: 'Request body must be an object.' } };
  }

  const errors: Record<string, string> = {};
  hasUnexpectedFields(
    input,
    new Set([
      'calendarId',
      'title',
      'start',
      'end',
      'timeZone',
      'description',
      'location'
    ]),
    errors
  );
  const calendarId = validateCalendarId(input, errors);
  const title = validateTitle(input, errors, false);
  const start = validateTime(input, 'start', errors);
  const end = validateTime(input, 'end', errors);
  const timeZone = validateTimeZone(input, errors);
  const description = validateOptionalText(input, 'description', 8_192, errors);
  const location = validateOptionalText(input, 'location', 500, errors);

  if (
    input.timeZone !== undefined &&
    start === undefined &&
    end === undefined
  ) {
    errors.timeZone = 'timeZone requires at least one updated time field.';
  }
  if (start && end && Date.parse(start) >= Date.parse(end)) {
    errors.end = 'Must be later than start.';
  }

  const hasEditableField =
    title !== undefined ||
    start !== undefined ||
    end !== undefined ||
    description !== undefined ||
    location !== undefined;
  if (!hasEditableField) {
    errors.body = 'Provide at least one event field to update.';
  }
  if (Object.keys(errors).length > 0) return { success: false, errors };

  return {
    success: true,
    value: {
      calendarId,
      ...(title === undefined ? {} : { title }),
      ...(start === undefined ? {} : { start }),
      ...(end === undefined ? {} : { end }),
      ...(timeZone === undefined ? {} : { timeZone }),
      ...(description === undefined ? {} : { description }),
      ...(location === undefined ? {} : { location })
    }
  };
}

export function validateCalendarEventDeleteInput(
  input: unknown
): CalendarEventInputValidation<CalendarEventDeleteInput> {
  if (!isRecord(input)) {
    return { success: false, errors: { body: 'Request query must be an object.' } };
  }

  const errors: Record<string, string> = {};
  hasUnexpectedFields(input, new Set(['calendarId']), errors);
  const calendarId = validateCalendarId(input, errors);
  if (Object.keys(errors).length > 0) return { success: false, errors };

  return { success: true, value: { calendarId } };
}
