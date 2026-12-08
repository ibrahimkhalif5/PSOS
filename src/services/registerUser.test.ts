import { describe, expect, it, vi } from 'vitest';
import { getConsentPolicyVersions } from '../config/env.js';
import type { NewRegisteredUser, RegistrationDependencies } from './registerUser.js';
import { registerUser } from './registerUser.js';

const input = {
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya.chen@example.com',
  password: 'P@ssw0rd-Example',
  ageConfirmed: true,
  acceptTermsOfService: true,
  acceptPrivacyPolicy: true
} as const;

const testVersions = {
  termsOfService: 'TEST-UNAPPROVED-TERMS',
  privacyPolicy: 'TEST-UNAPPROVED-PRIVACY'
};

function makeDependencies(
  overrides: Partial<RegistrationDependencies> = {}
) {
  const getPolicyVersions = vi.fn(() => testVersions);
  const hashPassword = vi.fn(async (password: string) => `test-hash:${password}`);
  const persistUser = vi.fn(async (user: NewRegisteredUser) => ({
    id: 'synthetic-user-id',
    email: user.email
  }));
  const dependencies: RegistrationDependencies = {
    getPolicyVersions,
    hashPassword,
    persistUser,
    ...overrides
  };

  return { dependencies, getPolicyVersions, hashPassword, persistUser };
}

describe('registerUser service', () => {
  it('hashes the password and persists only server-controlled account data', async () => {
    const mocks = makeDependencies();

    const result = await registerUser(input, mocks.dependencies);

    expect(result).toEqual({
      status: 'created',
      id: 'synthetic-user-id',
      email: input.email
    });
    expect(mocks.hashPassword).toHaveBeenCalledWith(input.password);
    expect(mocks.persistUser).toHaveBeenCalledTimes(1);

    const saved = mocks.persistUser.mock.calls[0]?.[0];
    expect(saved).toMatchObject({
      firstName: input.firstName,
      lastName: input.lastName,
      email: input.email,
      passwordHash: `test-hash:${input.password}`,
      registrationMethod: 'email_password',
      emailVerifiedAt: null,
      ageConfirmed: true,
      termsConsent: { version: testVersions.termsOfService },
      privacyConsent: { version: testVersions.privacyPolicy }
    });
    expect(saved?.termsConsent.acceptedAt).toBeInstanceOf(Date);
    expect(saved?.privacyConsent.acceptedAt).toBeInstanceOf(Date);
    expect(saved?.termsConsent.acceptedAt).toEqual(saved?.privacyConsent.acceptedAt);
    expect(saved).not.toHaveProperty('password');
  });

  it('persists a first-name-only account when last name is omitted', async () => {
    const mocks = makeDependencies();
    const { lastName: _lastName, ...firstNameOnlyInput } = input;

    await registerUser(firstNameOnlyInput, mocks.dependencies);

    const saved = mocks.persistUser.mock.calls[0]?.[0];
    expect(saved).toMatchObject({ firstName: input.firstName });
    expect(saved).not.toHaveProperty('lastName');
  });

  it('does not hash or persist when policy versions are unavailable', async () => {
    const mocks = makeDependencies({
      getPolicyVersions: () => undefined
    });

    const result = await registerUser(input, mocks.dependencies);

    expect(result).toEqual({ status: 'policy-configuration-missing' });
    expect(mocks.hashPassword).not.toHaveBeenCalled();
    expect(mocks.persistUser).not.toHaveBeenCalled();
  });

  it('translates MongoDB duplicate-key errors to a generic conflict result', async () => {
    const mocks = makeDependencies({
      persistUser: async () => {
        throw Object.assign(new Error('duplicate key for maya.chen@example.com'), {
          code: 11000
        });
      }
    });

    await expect(registerUser(input, mocks.dependencies)).resolves.toEqual({
      status: 'duplicate'
    });
  });

  it('propagates unexpected persistence errors for the route to handle safely', async () => {
    const mocks = makeDependencies({
      persistUser: async () => {
        throw new Error('database connection failure');
      }
    });

    await expect(registerUser(input, mocks.dependencies)).rejects.toThrow(
      'database connection failure'
    );
  });
});

describe('consent policy version configuration', () => {
  it('requires both server-configured versions', () => {
    expect(
      getConsentPolicyVersions(
        { TERMS_OF_SERVICE_VERSION: 'approved-terms-1' },
        'development'
      )
    ).toBeUndefined();
  });

  it('rejects clearly synthetic policy versions in production', () => {
    expect(
      getConsentPolicyVersions(
        {
          TERMS_OF_SERVICE_VERSION: 'DEV-UNAPPROVED-TERMS',
          PRIVACY_POLICY_VERSION: 'DEV-UNAPPROVED-PRIVACY'
        },
        'production'
      )
    ).toBeUndefined();
  });

  it('accepts configured versions that are not marked synthetic', () => {
    expect(
      getConsentPolicyVersions(
        {
          TERMS_OF_SERVICE_VERSION: 'approved-terms-1',
          PRIVACY_POLICY_VERSION: 'approved-privacy-1'
        },
        'production'
      )
    ).toEqual({
      termsOfService: 'approved-terms-1',
      privacyPolicy: 'approved-privacy-1'
    });
  });
});
