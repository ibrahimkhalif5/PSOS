import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type {
  AuthenticateUserDependencies,
  LoginAccountRecord
} from './authenticateUser.js';
import {
  authenticateUserWithEmailPassword,
  getAuthenticatedUserProfile,
  updateAuthenticatedUserProfile
} from './authenticateUser.js';

const account: LoginAccountRecord = {
  _id: new Types.ObjectId('65f1a4b2c3d4e5f678901234'),
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya.chen@example.com',
  registrationMethod: 'email_password',
  passwordHash: 'synthetic-password-hash',
  emailVerifiedAt: new Date('2026-11-25T12:00:00.000Z')
};

function makeDependencies(
  overrides: Partial<AuthenticateUserDependencies> = {}
) {
  const findAccount = vi.fn(overrides.findAccount ?? (async () => account));
  const verifyPassword = vi.fn(overrides.verifyPassword ?? (async () => true));
  const findProfile = vi.fn(overrides.findProfile ?? (async () => account));
  const updateProfile = vi.fn(overrides.updateProfile ?? (async () => account));
  const dependencies: AuthenticateUserDependencies = {
    findAccount,
    verifyPassword,
    findProfile,
    updateProfile
  };
  return {
    dependencies,
    findAccount,
    verifyPassword,
    findProfile,
    updateProfile
  };
}

describe('authenticateUserWithEmailPassword', () => {
  it('returns only safe profile data for a verified password account', async () => {
    const mocks = makeDependencies();

    const result = await authenticateUserWithEmailPassword(
      account.email,
      'synthetic-password',
      mocks.dependencies
    );

    expect(result).toEqual({
      status: 'authenticated',
      user: {
        id: account._id.toString(),
        firstName: 'Maya',
        lastName: 'Chen',
        email: 'maya.chen@example.com',
        emailVerified: true
      }
    });
    expect(mocks.verifyPassword).toHaveBeenCalledWith(
      'synthetic-password',
      'synthetic-password-hash'
    );
    expect(JSON.stringify(result)).not.toContain('passwordHash');
    expect(JSON.stringify(result)).not.toContain('registrationMethod');
  });

  it('returns a safe first-name-only profile for an existing account without last name', async () => {
    const { lastName: _lastName, ...firstNameOnlyAccount } = account;
    const mocks = makeDependencies({
      findAccount: async () => firstNameOnlyAccount
    });

    const result = await authenticateUserWithEmailPassword(
      account.email,
      'synthetic-password',
      mocks.dependencies
    );

    expect(result).toEqual({
      status: 'authenticated',
      user: {
        id: account._id.toString(),
        firstName: 'Maya',
        email: 'maya.chen@example.com',
        emailVerified: true
      }
    });
  });

  it('returns one generic result when the password does not match', async () => {
    const mocks = makeDependencies({
      verifyPassword: async () => false
    });

    await expect(
      authenticateUserWithEmailPassword(
        account.email,
        'incorrect-password',
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'invalid-credentials' });
  });

  it('rejects a correct password for an unverified account', async () => {
    const mocks = makeDependencies({
      findAccount: async () => ({ ...account, emailVerifiedAt: null })
    });

    await expect(
      authenticateUserWithEmailPassword(
        account.email,
        'synthetic-password',
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'email-not-verified' });
  });

  it('does not allow Google accounts to use password login', async () => {
    const mocks = makeDependencies({
      findAccount: async () => ({
        ...account,
        registrationMethod: 'google',
        passwordHash: undefined
      })
    });

    await expect(
      authenticateUserWithEmailPassword(
        account.email,
        'synthetic-password',
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'invalid-credentials' });
    expect(mocks.verifyPassword).toHaveBeenCalledOnce();
  });

  it('runs password verification for unknown addresses before returning generic credentials failure', async () => {
    const mocks = makeDependencies({
      findAccount: async () => null,
      verifyPassword: async () => false
    });

    await expect(
      authenticateUserWithEmailPassword(
        'unknown@example.com',
        'synthetic-password',
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'invalid-credentials' });
    expect(mocks.verifyPassword).toHaveBeenCalledOnce();
  });
});

describe('getAuthenticatedUserProfile', () => {
  it('returns a profile without querying for malformed user IDs', async () => {
    const mocks = makeDependencies();

    await expect(
      getAuthenticatedUserProfile('not-an-object-id', mocks.dependencies)
    ).resolves.toBeNull();
    expect(mocks.findProfile).not.toHaveBeenCalled();
  });

  it('returns only profile data for an existing session user', async () => {
    const mocks = makeDependencies();

    await expect(
      getAuthenticatedUserProfile(
        account._id.toString(),
        mocks.dependencies
      )
    ).resolves.toEqual({
      id: account._id.toString(),
      firstName: account.firstName,
      lastName: account.lastName,
      email: account.email,
      emailVerified: true
    });
  });

  describe('updateAuthenticatedUserProfile', () => {
    it('updates and returns a safe profile without changing omitted fields', async () => {
      const mocks = makeDependencies({
        updateProfile: async () => ({ ...account, firstName: 'Taylor' })
      });

      await expect(
        updateAuthenticatedUserProfile(
          account._id.toString(),
          { firstName: 'Taylor' },
          mocks.dependencies
        )
      ).resolves.toEqual({
        id: account._id.toString(),
        firstName: 'Taylor',
        lastName: 'Chen',
        email: account.email,
        emailVerified: true
      });
      expect(mocks.updateProfile).toHaveBeenCalledWith(
        account._id.toString(),
        { firstName: 'Taylor' }
      );
    });

    it('returns a safe profile without lastName after the surname is cleared', async () => {
      const { lastName: _lastName, ...firstNameOnlyAccount } = account;
      const mocks = makeDependencies({
        updateProfile: async () => firstNameOnlyAccount
      });

      await expect(
        updateAuthenticatedUserProfile(
          account._id.toString(),
          { lastName: null },
          mocks.dependencies
        )
      ).resolves.toEqual({
        id: account._id.toString(),
        firstName: account.firstName,
        email: account.email,
        emailVerified: true
      });
      expect(mocks.updateProfile).toHaveBeenCalledWith(
        account._id.toString(),
        { lastName: null }
      );
    });

    it('does not attempt persistence for a malformed session user ID', async () => {
      const mocks = makeDependencies();

      await expect(
        updateAuthenticatedUserProfile(
          'not-an-object-id',
          { firstName: 'Taylor' },
          mocks.dependencies
        )
      ).resolves.toBeNull();
      expect(mocks.updateProfile).not.toHaveBeenCalled();
    });
  });
});
