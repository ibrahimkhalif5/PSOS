export type SelectedCalendarsValidation =
  | { success: true; value: string[] }
  | { success: false; errors: Record<string, string> };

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
  if (input === undefined) return 10;
  if (
    typeof input !== 'string' ||
    !/^(?:[1-9]|10)$/.test(input)
  ) {
    return undefined;
  }
  return Number(input);
}
