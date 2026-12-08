import { describe, expect, it } from 'vitest';
import { validateGoogleSignInInput } from './googleSignIn.js';

describe('validateGoogleSignInInput', () => {
  it('normalizes the credential and accepts optional consent flags', () => {
    expect(
      validateGoogleSignInInput({
        credential: '  synthetic-id-token  ',
        ageConfirmed: true,
        acceptTermsOfService: true,
        acceptPrivacyPolicy: true
      })
    ).toEqual({
      success: true,
      value: {
        credential: 'synthetic-id-token',
        ageConfirmed: true,
        acceptTermsOfService: true,
        acceptPrivacyPolicy: true
      }
    });
  });

  it.each([
    ['missing credential', {}],
    ['non-string credential', { credential: 42 }],
    ['oversized credential', { credential: 'x'.repeat(16_385) }],
    ['non-boolean consent', { credential: 'token', ageConfirmed: 'yes' }],
    ['unexpected field', { credential: 'token', email: 'person@example.test' }]
  ])('rejects %s', (_description, body) => {
    expect(validateGoogleSignInInput(body).success).toBe(false);
  });
});
