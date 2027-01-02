import { isValidVerificationTokenFormat } from './verifyEmail.js';
import { getPasswordValidationError } from './password.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface PasswordResetRequestInput {
  email: string;
}

export interface PasswordResetCompletionInput {
  token: string;
  newPassword: string;
}

export type PasswordResetValidation<T> =
  | { success: true; value: T }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validatePasswordResetRequestInput(
  body: unknown
): PasswordResetValidation<PasswordResetRequestInput> {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => field !== 'email')) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const email =
    typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !emailPattern.test(email)) {
    return {
      success: false,
      errors: { email: 'Must be a valid email address.' }
    };
  }
  return { success: true, value: { email } };
}

export function validatePasswordResetCompletionInput(
  body: unknown
): PasswordResetValidation<PasswordResetCompletionInput> {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => field !== 'token' && field !== 'newPassword')) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const errors: Record<string, string> = {};
  const token = typeof body.token === 'string' ? body.token : '';
  const newPassword =
    typeof body.newPassword === 'string' ? body.newPassword : '';

  if (!isValidVerificationTokenFormat(token)) {
    errors.token = 'Must be a valid URL-safe password reset token.';
  }
  const passwordError = getPasswordValidationError(body.newPassword);
  if (passwordError) errors.newPassword = passwordError;
  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, value: { token, newPassword } };
}
