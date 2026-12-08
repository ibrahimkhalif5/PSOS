export interface ProfileUpdateInput {
  firstName?: string;
  lastName?: string | null;
}

export type ProfileUpdateValidation =
  | { success: true; value: ProfileUpdateInput }
  | { success: false; errors: Record<string, string> };

const allowedFields = new Set(['firstName', 'lastName']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasField(body: Record<string, unknown>, field: string): boolean {
  return Object.prototype.hasOwnProperty.call(body, field);
}

export function validateProfileUpdateInput(
  body: unknown
): ProfileUpdateValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    };
  }

  const errors: Record<string, string> = {};
  const value: ProfileUpdateInput = {};

  if (hasField(body, 'firstName')) {
    if (typeof body.firstName !== 'string' || !body.firstName.trim()) {
      errors.firstName = 'Must be a non-empty string.';
    } else {
      value.firstName = body.firstName.trim();
    }
  }

  if (hasField(body, 'lastName')) {
    if (typeof body.lastName !== 'string') {
      errors.lastName = 'Must be a string.';
    } else {
      value.lastName = body.lastName.trim() || null;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }
  if (Object.keys(value).length === 0) {
    return {
      success: false,
      errors: { body: 'At least one field is required.' }
    };
  }

  return { success: true, value };
}
