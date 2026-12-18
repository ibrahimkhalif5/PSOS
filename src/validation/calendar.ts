export type SelectedCalendarsValidation =
  | { success: true; value: string[] }
  | { success: false; errors: Record<string, string> };

export interface CalendarEventsQuery {
  calendarId: string;
  maxResults: number;
  pageToken?: string;
  timeMin: string;
  timeMax?: string;
}

export type CalendarEventsQueryValidation =
  | { success: true; value: CalendarEventsQuery }
  | { success: false; errors: Record<string, string> };

export const DEFAULT_CALENDAR_EVENT_PAGE_SIZE = 10;
export const MAX_CALENDAR_EVENT_PAGE_SIZE = 100;
const maxPageTokenLength = 4096;

export function validateSelectedCalendarsInput(
  input: unknown
): SelectedCalendarsValidation {
  const errors: Record<string, string> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      success: false,
      errors: { body: 'Request body must be an object.' }
    };
  }

  const body = input as Record<string, unknown>;
  if (Object.keys(body).some((key) => key !== 'calendarIds')) {
    errors.body = 'Only calendarIds may be supplied.';
  }
  if (!Array.isArray(body.calendarIds) || body.calendarIds.length > 100) {
    errors.calendarIds = 'Provide an array of up to 100 calendar IDs.';
  } else {
    const calendarIds: string[] = [];
    for (const id of body.calendarIds) {
      if (typeof id !== 'string' || !id.trim() || id.trim().length > 255) {
        errors.calendarIds = 'Each calendar ID must be a non-empty string.';
        break;
      }
      calendarIds.push(id.trim());
    }
    if (
      !errors.calendarIds &&
      new Set(calendarIds).size !== calendarIds.length
    ) {
      errors.calendarIds = 'Calendar IDs must not contain duplicates.';
    }
    if (Object.keys(errors).length === 0) {
      return { success: true, value: calendarIds };
    }
  }

  return { success: false, errors };
}

export function validateCalendarEventLimit(
  input: unknown
): number | undefined {
  if (input === undefined) return DEFAULT_CALENDAR_EVENT_PAGE_SIZE;
  if (
    typeof input !== 'string' ||
    !/^(?:[1-9]\d?|100)$/.test(input)
  ) {
    return undefined;
  }
  return Number(input);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidCalendarDateTime(value: string): boolean {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-](\d{2}):(\d{2}))$/i.exec(
      value
    );
  if (!match) return false;

  const [, yearValue, monthValue, dayValue, hourValue, minuteValue, secondValue, offsetHourValue, offsetMinuteValue] =
    match;
  const year = Number(yearValue);
  const month = Number(monthValue);
  const day = Number(dayValue);
  const hour = Number(hourValue);
  const minute = Number(minuteValue);
  const second = Number(secondValue);
  const offsetHour = offsetHourValue === undefined ? 0 : Number(offsetHourValue);
  const offsetMinute =
    offsetMinuteValue === undefined ? 0 : Number(offsetMinuteValue);
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 23 ||
    offsetMinute > 59 ||
    !Number.isFinite(Date.parse(value))
  ) {
    return false;
  }

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31
  ];
  return day >= 1 && day <= daysInMonth[month - 1];
}

export function validateCalendarEventsQuery(
  input: unknown
): CalendarEventsQueryValidation {
  if (!isRecord(input)) {
    return { success: false, errors: { query: 'Query parameters are invalid.' } };
  }

  const errors: Record<string, string> = {};
  const calendarId =
    typeof input.calendarId === 'string' ? input.calendarId.trim() : '';
  if (!calendarId) errors.calendarId = 'A calendarId is required.';

  const maxResults = validateCalendarEventLimit(input.maxResults);
  if (maxResults === undefined) {
    errors.maxResults = `Must be an integer from 1 to ${MAX_CALENDAR_EVENT_PAGE_SIZE}.`;
  }

  let pageToken: string | undefined;
  if (input.pageToken !== undefined) {
    if (
      typeof input.pageToken !== 'string' ||
      input.pageToken.length === 0 ||
      input.pageToken.length > maxPageTokenLength ||
      input.pageToken.trim() !== input.pageToken ||
      /[\u0000-\u001f\u007f]/.test(input.pageToken)
    ) {
      errors.pageToken = 'Must be a valid continuation token.';
    } else {
      pageToken = input.pageToken;
    }
  }

  let timeMin = new Date().toISOString();
  if (input.timeMin !== undefined) {
    if (
      typeof input.timeMin !== 'string' ||
      !isValidCalendarDateTime(input.timeMin)
    ) {
      errors.timeMin = 'Must be a valid RFC3339 date-time.';
    } else {
      timeMin = input.timeMin;
    }
  }

  let timeMax: string | undefined;
  if (input.timeMax !== undefined) {
    if (
      typeof input.timeMax !== 'string' ||
      !isValidCalendarDateTime(input.timeMax)
    ) {
      errors.timeMax = 'Must be a valid RFC3339 date-time.';
    } else {
      timeMax = input.timeMax;
      if (Date.parse(timeMax) <= Date.parse(timeMin)) {
        errors.timeMax = 'Must be later than timeMin.';
      }
    }
  }

  if (Object.keys(errors).length > 0 || maxResults === undefined) {
    return { success: false, errors };
  }

  return {
    success: true,
    value: {
      calendarId,
      maxResults,
      ...(pageToken ? { pageToken } : {}),
      timeMin,
      ...(timeMax ? { timeMax } : {})
    }
  };
}
