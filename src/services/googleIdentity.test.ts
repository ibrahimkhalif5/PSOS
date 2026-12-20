import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import {
  authenticateWithGoogle,
  type GoogleIdentityDependencies
} from './googleIdentity.js';
import { GoogleOAuthConfigurationError } from '../config/env.js';

const now = new Date('2026-12-04T12:00:00.000Z');
const audience = 'parentsos-test-client.apps.googleusercontent.com';
const input = {
  credential: 'synthetic-id-token',
  ageConfirmed: true,
  acceptTermsOfService: true,
  acceptPrivacyPolicy: true
};
const claims = {
  sub: 'google-subject-123',
  iss: 'https://accounts.google.com',
  aud: audience,
  exp: Math.floor(now.getTime() / 1000) + 300,
  email: 'Maya.Chen@example.test',
  email_verified: true,
  given_name: 'Maya',
  family_name: 'Chen',
  name: 'Maya Chen'
};
const account = {
  _id: new Types.ObjectId('65f1a4b2c3d4e5f678901234'),
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya.chen@example.test',
  registrationMethod: 'google' as const,
  googleSubject: 'google-subject-123',
  emailVerifiedAt: now
};
const policies = {
  termsOfService: 'terms-test-1',
  privacyPolicy: 'privacy-test-1'
};

function createDependencies(
  overrides: Partial<GoogleIdentityDependencies> = {}
): GoogleIdentityDependencies {
  return {
    getClientId: () => audience,
    getPolicyVersions: () => policies,
    verifyCredential: async () => claims,
    findBySubject: async () => null,
    findByEmail: async () => null,
    createAccount: async (created) => ({
      ...account,
      firstName: created.firstName,
      lastName: created.lastName,
      email: created.email,
      registrationMethod: created.registrationMethod,
      googleSubject: created.googleSubject,
      emailVerifiedAt: created.emailVerifiedAt
    }),
    now: () => now,
    ...overrides
  };
}

describe('authenticateWithGoogle', () => {
  it('creates a verified account with server-controlled consent versions', async () => {
    const createAccount = vi.fn(createDependencies().createAccount);
    const dependencies = createDependencies({ createAccount });

    const result = await authenticateWithGoogle(input, dependencies);

    expect(result).toEqual({
      status: 'authenticated',
      isNewUser: true,
      user: {
        id: account._id.toString(),
        firstName: 'Maya',
        lastName: 'Chen',
        email: 'maya.chen@example.test',
        emailVerified: true
      }
    });
    expect(createAccount).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'maya.chen@example.test',
        registrationMethod: 'google',
        googleSubject: 'google-subject-123',
        emailVerifiedAt: now,
        ageConfirmed: true,
        termsConsent: { version: policies.termsOfService, acceptedAt: now },
        privacyConsent: { version: policies.privacyPolicy, acceptedAt: now }
      })
    );
    expect(JSON.stringify(result)).not.toContain('googleSubject');
  });

  it('allows the same Google identity to register again after its account is deleted', async () => {
    type StoredGoogleAccount = {
      _id: Types.ObjectId;
      firstName: string;
      lastName?: string;
      email: string;
      registrationMethod: 'google';
      googleSubject: string;
      emailVerifiedAt: Date;
    };
    const stored = { account: null as StoredGoogleAccount | null };
    const createAccount = vi.fn<GoogleIdentityDependencies['createAccount']>(
      async (created) => {
        const createdAccount: StoredGoogleAccount = {
          _id: new Types.ObjectId(),
          firstName: created.firstName,
          ...(created.lastName ? { lastName: created.lastName } : {}),
          email: created.email,
          registrationMethod: 'google',
          googleSubject: created.googleSubject ?? account.googleSubject,
          emailVerifiedAt: created.emailVerifiedAt ?? now
        };
        stored.account = createdAccount;
        return createdAccount;
      }
    );
    const dependencies = createDependencies({
      findBySubject: async (subject) =>
        stored.account?.googleSubject === subject ? stored.account : null,
      findByEmail: async (email) =>
        stored.account?.email === email ? stored.account : null,
      createAccount
    });

    const firstRegistration = await authenticateWithGoogle(input, dependencies);
    expect(firstRegistration).toMatchObject({
      status: 'authenticated',
      isNewUser: true
    });
    expect(stored.account?.googleSubject).toBe('google-subject-123');

    // Account deletion removes the user document and releases its unique email/subject.
    stored.account = null;

    const registrationAfterDeletion = await authenticateWithGoogle(
      input,
      dependencies
    );
    expect(registrationAfterDeletion).toMatchObject({
      status: 'authenticated',
      isNewUser: true,
      user: { email: 'maya.chen@example.test' }
    });
    expect(createAccount).toHaveBeenCalledTimes(2);
  });

  it('verifies each repeated attempt using the credential supplied for that attempt', async () => {
    const verifyCredential = vi
      .fn<GoogleIdentityDependencies['verifyCredential']>()
      .mockRejectedValueOnce(new Error('expired credential'))
      .mockResolvedValueOnce(claims);
    const dependencies = createDependencies({ verifyCredential });

    await expect(
      authenticateWithGoogle({ ...input, credential: 'expired-id-token' }, dependencies)
    ).resolves.toEqual({ status: 'invalid-credential' });
    await expect(
      authenticateWithGoogle({ ...input, credential: 'fresh-id-token' }, dependencies)
    ).resolves.toMatchObject({
      status: 'authenticated',
      isNewUser: true
    });

    expect(verifyCredential).toHaveBeenNthCalledWith(
      1,
      'expired-id-token',
      audience
    );
    expect(verifyCredential).toHaveBeenNthCalledWith(
      2,
      'fresh-id-token',
      audience
    );
  });

  it('authenticates a returning subject without requiring registration consent', async () => {
    const createAccount = vi.fn();
    const result = await authenticateWithGoogle(
      { credential: input.credential },
      createDependencies({
        findBySubject: async () => account,
        createAccount
      })
    );

    expect(result).toMatchObject({
      status: 'authenticated',
      isNewUser: false,
      user: { email: 'maya.chen@example.test' }
    });
    expect(createAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['email/password', 'email_password' as const],
    ['another Google identity', 'google' as const]
  ])('never links an existing %s account by matching email', async (_name, method) => {
    const createAccount = vi.fn();
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        findByEmail: async () => ({
          ...account,
          registrationMethod: method,
          googleSubject: method === 'google' ? 'different-google-subject' : undefined
        }),
        createAccount
      })
    );

    expect(result).toEqual({ status: 'account-conflict' });
    expect(createAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['age', { ageConfirmed: false }],
    ['Terms of Service', { acceptTermsOfService: false }],
    ['Privacy Policy', { acceptPrivacyPolicy: false }]
  ])('requires explicit %s confirmation before creating a new account', async (_label, unconfirmed) => {
    const createAccount = vi.fn();
    const result = await authenticateWithGoogle(
      { ...input, ...unconfirmed },
      createDependencies({ createAccount })
    );

    expect(result).toEqual({ status: 'consent-required' });
    expect(createAccount).not.toHaveBeenCalled();
  });

  it.each([
    ['wrong issuer', { iss: 'https://attacker.example' }],
    ['expired credential', { exp: Math.floor(now.getTime() / 1000) }],
    ['unverified email', { email_verified: false }],
    ['missing subject', { sub: '' }]
  ])('rejects claims with %s', async (_description, invalidClaim) => {
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        verifyCredential: async () => ({ ...claims, ...invalidClaim })
      })
    );

    expect(result).toEqual({ status: 'invalid-credential' });
  });

  it('classifies an audience mismatch as configuration, not a bad credential', async () => {
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        verifyCredential: async () => ({ ...claims, aud: 'another-client-id' })
      })
    );

    expect(result).toEqual({ status: 'configuration-mismatch' });
  });

  it.each([
    [
      'wrong audience',
      new Error('Wrong recipient, payload audience != requiredAudience'),
      'configuration-mismatch'
    ],
    [
      'Google certificate endpoint outage',
      new Error('Failed to retrieve verification certificates: upstream unavailable'),
      'verification-unavailable'
    ]
  ])('does not classify %s as an invalid credential', async (_description, error, status) => {
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        verifyCredential: async () => { throw error }
      })
    );

    expect(result).toEqual({ status });
    expect(JSON.stringify(result)).not.toContain(error.message);
  });

  it('rejects provider verification errors without exposing them', async () => {
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        verifyCredential: async () => {
          throw new Error('provider error containing synthetic-id-token');
        }
      })
    );

    expect(result).toEqual({ status: 'invalid-credential' });
    expect(JSON.stringify(result)).not.toContain('synthetic-id-token');
  });

  it('reports missing client configuration as unavailable', async () => {
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        getClientId: () => {
          throw new GoogleOAuthConfigurationError('missing configuration');
        }
      })
    );

    expect(result).toEqual({ status: 'configuration-missing' });
  });

  it('reports missing policy versions without creating an account', async () => {
    const createAccount = vi.fn();
    const result = await authenticateWithGoogle(
      input,
      createDependencies({ getPolicyVersions: () => undefined, createAccount })
    );

    expect(result).toEqual({ status: 'policy-configuration-missing' });
    expect(createAccount).not.toHaveBeenCalled();
  });

  it('treats a concurrent creation of the same subject as a returning sign-in', async () => {
    const findBySubject = vi
      .fn<GoogleIdentityDependencies['findBySubject']>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(account);
    const result = await authenticateWithGoogle(
      input,
      createDependencies({
        findBySubject,
        createAccount: async () => {
          throw { code: 11000 };
        }
      })
    );

    expect(result).toMatchObject({
      status: 'authenticated',
      isNewUser: false
    });
  });
});
