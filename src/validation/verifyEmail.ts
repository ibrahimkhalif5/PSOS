export interface VerifyEmailInput {
  token: string;
}

export type VerifyEmailValidation =
  | { success: true; value: VerifyEmailInput }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidVerificationTokenFormat(token: string): boolean {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;

  const decoded = Buffer.from(token, 'base64url');
  return decoded.length === 32 && decoded.toString('base64url') === token;
}

export function validateVerifyEmailInput(body: unknown): VerifyEmailValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => field !== 'token')) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  if (
    typeof body.token !== 'string' ||
    !isValidVerificationTokenFormat(body.token)
  ) {
    return {
      success: false,
      errors: { token: 'Must be a valid URL-safe verification token.' }
    };
  }

  return { success: true, value: { token: body.token } };
}
