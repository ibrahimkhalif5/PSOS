export interface GoogleSignInInput {
  credential: string;
  ageConfirmed?: boolean;
  acceptTermsOfService?: boolean;
  acceptPrivacyPolicy?: boolean;
}

export type GoogleSignInValidation =
  | { success: true; value: GoogleSignInInput }
  | { success: false; errors: Record<string, string> };

const allowedFields = new Set([
  'credential',
  'ageConfirmed',
  'acceptTermsOfService',
  'acceptPrivacyPolicy'
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateGoogleSignInInput(
  body: unknown
): GoogleSignInValidation {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }

  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const errors: Record<string, string> = {};
  const credential =
    typeof body.credential === 'string' ? body.credential.trim() : '';

  if (!credential || credential.length > 16_384) {
    errors.credential = 'Must be a valid Google credential.';
  }

  const consentFields = [
    'ageConfirmed',
    'acceptTermsOfService',
    'acceptPrivacyPolicy'
  ] as const;
  for (const field of consentFields) {
    if (body[field] !== undefined && typeof body[field] !== 'boolean') {
      errors[field] = 'Must be a boolean.';
    }
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };

  return {
    success: true,
    value: {
      credential,
      ...(typeof body.ageConfirmed === 'boolean'
        ? { ageConfirmed: body.ageConfirmed }
        : {}),
      ...(typeof body.acceptTermsOfService === 'boolean'
        ? { acceptTermsOfService: body.acceptTermsOfService }
        : {}),
      ...(typeof body.acceptPrivacyPolicy === 'boolean'
        ? { acceptPrivacyPolicy: body.acceptPrivacyPolicy }
        : {})
    }
  };
}
