export interface LoginInput {
  email: string;
  password: string;
}

export type LoginValidation =
  | { success: true; value: LoginInput }
  | { success: false; errors: Record<string, string> };

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const maximumPasswordLength = 1_024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateLoginInput(body: unknown): LoginValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => field !== 'email' && field !== 'password')) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const errors: Record<string, string> = {};

  if (email.length > 254 || !emailPattern.test(email)) {
    errors.email = 'Must be a valid email address.';
  }
  if (
    typeof body.password !== 'string' ||
    password.length === 0 ||
    password.length > maximumPasswordLength
  ) {
    errors.password = 'Must be a non-empty string within the supported length.';
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, value: { email, password } };
}
