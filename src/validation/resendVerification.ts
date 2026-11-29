export interface ResendVerificationInput {
  email: string;
}

export type ResendVerificationValidation =
  | { success: true; value: ResendVerificationInput }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateResendVerificationInput(
  body: unknown
): ResendVerificationValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => field !== 'email')) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return {
      success: false,
      errors: { email: 'Must be a valid email address.' }
    };
  }

  return { success: true, value: { email } };
}
