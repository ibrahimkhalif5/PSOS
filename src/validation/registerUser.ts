import { isValidPassword } from './password.js';

export interface RegistrationInput {
  firstName: string;
  lastName?: string;
  email: string;
  password: string;
  ageConfirmed: true;
  acceptTermsOfService: true;
  acceptPrivacyPolicy: true;
}

export type RegistrationValidation =
  | { success: true; value: RegistrationInput }
  | { success: false; errors: Record<string, string> };

const allowedFields = new Set([
  'firstName',
  'lastName',
  'email',
  'password',
  'ageConfirmed',
  'acceptTermsOfService',
  'acceptPrivacyPolicy'
]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateRegistrationInput(body: unknown): RegistrationValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const errors: Record<string, string> = {};
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  let lastName: string | undefined;
  if (body.lastName !== undefined) {
    if (typeof body.lastName !== 'string') {
      errors.lastName = 'Must be a string.';
    } else {
      lastName = body.lastName.trim() || undefined;
    }
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!firstName) errors.firstName = 'Must be a non-empty string.';
  if (!emailPattern.test(email)) errors.email = 'Must be a valid email address.';

  if (typeof body.password !== 'string') {
    errors.password = 'Must be a string between 8 and 32 characters.';
  } else {
    if (!isValidPassword(password)) {
      errors.password = 'Must be between 8 and 32 characters.';
    }
  }

  if (body.ageConfirmed !== true) errors.ageConfirmed = 'Must be true.';
  if (body.acceptTermsOfService !== true) {
    errors.acceptTermsOfService = 'Must be true.';
  }
  if (body.acceptPrivacyPolicy !== true) {
    errors.acceptPrivacyPolicy = 'Must be true.';
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };

  return {
    success: true,
    value: {
      firstName,
      ...(lastName ? { lastName } : {}),
      email,
      password,
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true
    }
  };
}
