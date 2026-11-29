export interface CreateHouseholdInvitationInput {
  email: string;
}

export type HouseholdInvitationValidation =
  | { success: true; value: CreateHouseholdInvitationInput }
  | { success: false; errors: Record<string, string> };

export type InvitationTokenValidation =
  | { success: true; value: { token: string } }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateCreateHouseholdInvitationInput(
  body: unknown
): HouseholdInvitationValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => field !== 'email')) {
    return {
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    };
  }

  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      success: false,
      errors: { email: 'Must be a valid email address.' }
    };
  }
  return { success: true, value: { email } };
}

export function validateAcceptHouseholdInvitationInput(
  body: unknown
): InvitationTokenValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => field !== 'token')) {
    return {
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    };
  }

  const token = typeof body.token === 'string' ? body.token : '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return {
      success: false,
      errors: { token: 'Must be a valid invitation token.' }
    };
  }
  return { success: true, value: { token } };
}
