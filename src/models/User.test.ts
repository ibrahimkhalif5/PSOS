import { describe, expect, it } from 'vitest';
import { UserModel, userSchema, type User } from './User.js';

const consent = {
  version: 'test-version',
  acceptedAt: new Date('2026-11-25T12:00:00.000Z')
};

const validEmailUser: Omit<User, 'createdAt' | 'updatedAt'> = {
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.com',
  registrationMethod: 'email_password',
  passwordHash: 'synthetic-password-hash',
  emailVerifiedAt: null,
  ageConfirmed: true,
  termsConsent: consent,
  privacyConsent: consent
};

describe('User model', () => {
  it('accepts a valid email/password account and applies account defaults', async () => {
    const user = new UserModel(validEmailUser);

    await expect(user.validate()).resolves.toBeUndefined();
    expect(user.emailVerifiedAt).toBeNull();
    expect(user.ageConfirmed).toBe(true);
    expect(user.termsConsent.version).toBe('test-version');
    expect(user.privacyConsent.version).toBe('test-version');
    expect(user.createdAt).toBeUndefined();
    expect(user.updatedAt).toBeUndefined();
    expect(userSchema.options.timestamps).toBe(true);
  });

  it('requires non-empty first and last names', async () => {
    const missingNames = new UserModel({
      ...validEmailUser,
      firstName: ' ',
      lastName: ''
    });

    await expect(missingNames.validate()).rejects.toMatchObject({
      errors: {
        firstName: expect.anything(),
        lastName: expect.anything()
      }
    });
  });

  it('rejects invalid email formats', async () => {
    const user = new UserModel({ ...validEmailUser, email: 'not-an-email' });

    await expect(user.validate()).rejects.toMatchObject({
      errors: { email: expect.anything() }
    });
  });

  it('trims and lowercases email consistently', async () => {
    const user = new UserModel({
      ...validEmailUser,
      email: '  Maya.Chen@Example.COM  '
    });

    expect(user.email).toBe('maya.chen@example.com');
    await expect(user.validate()).resolves.toBeUndefined();
  });

  it('defines an explicit unique index on normalized email', () => {
    const emailIndex = userSchema
      .indexes()
      .find(([fields]) => fields.email === 1);

    expect(emailIndex?.[1].unique).toBe(true);
    expect(emailIndex?.[1].name).toBe('email_unique');
  });

  it('allows a Google account without a password hash', async () => {
    const googleUser = new UserModel({
      ...validEmailUser,
      registrationMethod: 'google',
      passwordHash: undefined
    });

    await expect(googleUser.validate()).resolves.toBeUndefined();
    expect(googleUser.passwordHash).toBeUndefined();
  });

  it('defaults age confirmation to false and requires both consent records', async () => {
    const user = new UserModel({
      ...validEmailUser,
      ageConfirmed: undefined,
      termsConsent: undefined,
      privacyConsent: undefined
    });

    expect(user.ageConfirmed).toBe(false);
    await expect(user.validate()).rejects.toMatchObject({
      errors: {
        termsConsent: expect.anything(),
        privacyConsent: expect.anything()
      }
    });
  });

  it('requires a password hash for email/password accounts', async () => {
    const user = new UserModel({
      ...validEmailUser,
      passwordHash: undefined
    });

    await expect(user.validate()).rejects.toMatchObject({
      errors: { passwordHash: expect.anything() }
    });
  });

  it('omits authentication fields from object and JSON serialization', () => {
    const user = new UserModel(validEmailUser);

    expect(user.schema.path('passwordHash').options.select).toBe(false);
    expect(user.toObject()).not.toHaveProperty('passwordHash');
    expect(user.toObject()).not.toHaveProperty('registrationMethod');
    expect(user.toJSON()).not.toHaveProperty('passwordHash');
    expect(user.toJSON()).not.toHaveProperty('registrationMethod');
    expect(JSON.stringify(user)).not.toContain('synthetic-password-hash');
  });

  it('keeps new accounts unverified unless a verification timestamp is supplied', () => {
    const unverifiedUser = new UserModel({
      ...validEmailUser,
      emailVerifiedAt: undefined
    });
    const verifiedAt = new Date('2026-11-25T13:00:00.000Z');
    const verifiedUser = new UserModel({
      ...validEmailUser,
      emailVerifiedAt: verifiedAt
    });

    expect(unverifiedUser.emailVerifiedAt).toBeNull();
    expect(verifiedUser.emailVerifiedAt).toEqual(verifiedAt);
  });
});
