import { describe, expect, it } from 'vitest';
import {
  validatePasswordResetCompletionInput,
  validatePasswordResetRequestInput
} from './passwordReset.js';
import { validateRegistrationInput } from './registerUser.js';

const validToken = Buffer.alloc(32, 7).toString('base64url');

describe('password reset validation', () => {
  it('normalizes valid request email addresses', () => {
    expect(
      validatePasswordResetRequestInput({ email: '  Test@Example.COM  ' })
    ).toEqual({
      success: true,
      value: { email: 'test@example.com' }
    });
  });

  it.each([
    ['malformed email', { email: 'not-an-email' }, 'email'],
    ['missing email', {}, 'email'],
    ['unexpected fields', { email: 'test@example.com', role: 'admin' }, 'body']
  ])('rejects %s', (_label, body, field) => {
    const result = validatePasswordResetRequestInput(body);
    expect(result).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });

  it('accepts a valid reset token and password using registration policy', () => {
    expect(
      validatePasswordResetCompletionInput({
        token: validToken,
        newPassword: 'new-password-63'
      })
    ).toEqual({
      success: true,
      value: { token: validToken, newPassword: 'new-password-63' }
    });
  });

  it('counts Unicode code points and preserves whitespace in new passwords', () => {
    const password = ` é١😀${'a'.repeat(27)} `;
    expect(password.length).toBe(33);
    expect(Array.from(password)).toHaveLength(32);

    expect(validateRegistrationInput({
      firstName: 'Test',
      email: 'parent@example.test',
      password,
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true
    })).toMatchObject({ success: true, value: { password } });
    expect(validatePasswordResetCompletionInput({
      token: validToken,
      newPassword: password
    })).toEqual({ success: true, value: { token: validToken, newPassword: password } });
  });

  it.each([
    ['missing token', { newPassword: 'new-password-63' }, 'token'],
    ['malformed token', { token: 'not-a-token', newPassword: 'new-password-63' }, 'token'],
    ['short password', { token: validToken, newPassword: 'short' }, 'newPassword'],
    ['long password', { token: validToken, newPassword: 'x'.repeat(33) }, 'newPassword'],
    ['password of invalid type', { token: validToken, newPassword: 123 }, 'newPassword'],
    ['unexpected fields', { token: validToken, newPassword: 'new-password-63', email: 'test@example.com' }, 'body']
  ])('rejects %s', (_label, body, field) => {
    const result = validatePasswordResetCompletionInput(body);
    expect(result).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });
});
