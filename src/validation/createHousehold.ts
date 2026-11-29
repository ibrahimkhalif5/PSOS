export interface CreateHouseholdInput {
  name?: string;
  cityProvince?: string;
  postalCode?: string;
}

export type CreateHouseholdValidation =
  | { success: true; value: CreateHouseholdInput }
  | { success: false; errors: Record<string, string> };

const householdFields = ['name', 'cityProvince', 'postalCode'] as const;
const allowedFields = new Set<string>(householdFields);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateCreateHouseholdInput(
  body: unknown
): CreateHouseholdValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const errors: Record<string, string> = {};
  const value: CreateHouseholdInput = {};

  for (const field of householdFields) {
    if (!(field in body)) continue;
    const rawValue = body[field];
    if (typeof rawValue !== 'string') {
      errors[field] = 'Must be a string.';
      continue;
    }

    const normalizedValue = rawValue.trim();
    if (normalizedValue) {
      value[field] = normalizedValue;
    }
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, value };
}
