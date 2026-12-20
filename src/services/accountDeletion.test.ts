import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import type {
  AccountDeletionAccount,
  AccountDeletionDependencies,
  AccountDeletionOperations
} from './accountDeletion.js';
import { requestAccountDeletion } from './accountDeletion.js';

const userId = '65f1a4b2c3d4e5f678901234';
const householdId = new Types.ObjectId('65f1a4b2c3d4e5f678901235');
const now = new Date('2026-12-11T17:00:00.000Z');
const requestInput = {
  confirmDeletion: true,
  scope: 'account' as const,
  reason: 'privacy_concerns' as const,
  currentPassword: 'P@ssw0rd-Example'
} as const;

function account(
  overrides: Partial<AccountDeletionAccount> = {}
): AccountDeletionAccount {
  return {
    _id: new Types.ObjectId(userId),
    registrationMethod: 'email_password',
    passwordHash: 'synthetic-password-hash',
    ...overrides
  };
}

function operations(
  overrides: Partial<AccountDeletionOperations> = {}
): AccountDeletionOperations {
  return {
    findAccount: vi.fn().mockResolvedValue(account()),
    findAcceptedMembership: vi.fn().mockResolvedValue(null),
    findOwnedHousehold: vi.fn().mockResolvedValue(null),
    hasOtherAcceptedMemberships: vi.fn().mockResolvedValue(false),
    deleteOwnedHousehold: vi.fn().mockResolvedValue(undefined),
    deleteAccountData: vi.fn().mockResolvedValue(true),
    saveDeletionFeedback: vi.fn().mockResolvedValue(undefined),
    ...overrides
  };
}

function dependencies(
  ops: AccountDeletionOperations,
  overrides: Partial<AccountDeletionDependencies> = {}
): AccountDeletionDependencies {
  return {
    findAccount: vi.fn().mockResolvedValue(account()),
    verifyPassword: vi.fn().mockResolvedValue(true),
    now: vi.fn().mockReturnValue(now),
    withTransaction: vi.fn(async (operation) => operation(ops)),
    ...overrides
  };
}

describe('account deletion service', () => {
  it('deletes an isolated owner account and its household after password verification', async () => {
    const ops = operations({
      findOwnedHousehold: vi.fn().mockResolvedValue({ _id: householdId })
    });
    const deps = dependencies(ops);

    await expect(
      requestAccountDeletion(userId, requestInput, undefined, deps)
    ).resolves.toEqual({ status: 'deleted' });

    expect(deps.verifyPassword).toHaveBeenCalledWith(
      requestInput.currentPassword,
      'synthetic-password-hash'
    );
    expect(ops.deleteAccountData).toHaveBeenCalledWith(
      new Types.ObjectId(userId)
    );
    expect(ops.deleteOwnedHousehold).toHaveBeenCalledWith(
      householdId,
      new Types.ObjectId(userId)
    );
    expect(ops.saveDeletionFeedback).toHaveBeenCalledWith({
      scope: requestInput.scope,
      reason: requestInput.reason,
      submittedAt: now
    });
  });

  it('stores the explanation with the anonymous feedback after successful deletion', async () => {
    const ops = operations();
    const input = {
      ...requestInput,
      reason: 'other' as const,
      explanation: 'I no longer need this account.'
    };

    await expect(
      requestAccountDeletion(userId, input, undefined, dependencies(ops))
    ).resolves.toEqual({ status: 'deleted' });

    expect(ops.saveDeletionFeedback).toHaveBeenCalledWith({
      scope: input.scope,
      reason: 'other',
      explanation: input.explanation,
      submittedAt: now
    });
  });

  it('requires a current password and rejects incorrect credentials', async () => {
    const ops = operations();
    const noPassword = dependencies(ops);
    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, currentPassword: undefined },
        undefined,
        noPassword
      )
    ).resolves.toEqual({ status: 'reauthentication-required' });
    expect(noPassword.withTransaction).not.toHaveBeenCalled();

    const emptyPassword = dependencies(ops);
    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, currentPassword: '' },
        undefined,
        emptyPassword
      )
    ).resolves.toEqual({ status: 'reauthentication-required' });
    expect(emptyPassword.verifyPassword).not.toHaveBeenCalled();
    expect(emptyPassword.withTransaction).not.toHaveBeenCalled();

    const wrongPassword = dependencies(ops, {
      verifyPassword: vi.fn().mockResolvedValue(false)
    });
    await expect(
      requestAccountDeletion(userId, requestInput, undefined, wrongPassword)
    ).resolves.toEqual({ status: 'invalid-credentials' });
    expect(wrongPassword.withTransaction).not.toHaveBeenCalled();
  });

  it('allows deletion without a household or accepted co-parent membership', async () => {
    const ops = operations({
      findAcceptedMembership: vi.fn().mockResolvedValue(null),
      findOwnedHousehold: vi.fn().mockResolvedValue(null)
    });

    await expect(
      requestAccountDeletion(
        userId,
        requestInput,
        undefined,
        dependencies(ops)
      )
    ).resolves.toEqual({ status: 'deleted' });

    expect(ops.deleteAccountData).toHaveBeenCalledWith(
      new Types.ObjectId(userId)
    );
    expect(ops.deleteOwnedHousehold).not.toHaveBeenCalled();
  });

  it('requires recent authentication for Google-only accounts', async () => {
    const googleAccount = account({
      registrationMethod: 'google',
      passwordHash: undefined,
      googleSubject: 'synthetic-google-subject'
    });
    const ops = operations({
      findAccount: vi.fn().mockResolvedValue(googleAccount)
    });
    const deps = dependencies(ops, {
      findAccount: vi.fn().mockResolvedValue(googleAccount)
    });

    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, currentPassword: undefined },
        { userId, authenticatedAt: now.getTime() - 60_000 },
        deps
      )
    ).resolves.toEqual({ status: 'deleted' });
    expect(deps.verifyPassword).not.toHaveBeenCalled();

    const stale = dependencies(ops, {
      findAccount: vi.fn().mockResolvedValue(googleAccount)
    });
    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, currentPassword: undefined },
        { userId, authenticatedAt: now.getTime() - 6 * 60_000 },
        stale
      )
    ).resolves.toEqual({ status: 'google-reauthentication-required' });
    expect(stale.withTransaction).not.toHaveBeenCalled();
  });

  it.each([
    undefined,
    { userId, authenticatedAt: now.getTime() - 5 * 60_000 - 1 },
    { userId: '65f1a4b2c3d4e5f678901236', authenticatedAt: now.getTime() },
    { userId, authenticatedAt: now.getTime() + 1 }
  ])('rejects missing, stale, mismatched, or future Google authentication', async (authentication) => {
    const googleAccount = account({
      registrationMethod: 'google',
      passwordHash: undefined,
      googleSubject: 'synthetic-google-subject'
    });
    const ops = operations({
      findAccount: vi.fn().mockResolvedValue(googleAccount)
    });
    const deps = dependencies(ops, {
      findAccount: vi.fn().mockResolvedValue(googleAccount)
    });

    await expect(
      requestAccountDeletion(userId, requestInput, authentication, deps)
    ).resolves.toEqual({ status: 'google-reauthentication-required' });
    expect(deps.withTransaction).not.toHaveBeenCalled();
  });

  it('requires password verification for a password-bearing Google account', async () => {
    const googleAccountWithPassword = account({
      registrationMethod: 'google',
      googleSubject: 'synthetic-google-subject'
    });
    const ops = operations({
      findAccount: vi.fn().mockResolvedValue(googleAccountWithPassword)
    });
    const deps = dependencies(ops, {
      findAccount: vi.fn().mockResolvedValue(googleAccountWithPassword)
    });
    const googleAuthentication = {
      userId,
      authenticatedAt: now.getTime()
    };

    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, currentPassword: '' },
        googleAuthentication,
        deps
      )
    ).resolves.toEqual({ status: 'reauthentication-required' });
    expect(deps.withTransaction).not.toHaveBeenCalled();

    await expect(
      requestAccountDeletion(userId, requestInput, googleAuthentication, deps)
    ).resolves.toEqual({ status: 'deleted' });
    expect(deps.verifyPassword).toHaveBeenCalledWith(
      requestInput.currentPassword,
      googleAccountWithPassword.passwordHash
    );
  });

  it('rejects co-parent account deletion without changing shared records', async () => {
    const ops = operations({
      findAcceptedMembership: vi.fn().mockResolvedValue({ householdId })
    });
    await expect(
      requestAccountDeletion(
        userId,
        requestInput,
        undefined,
        dependencies(ops)
      )
    ).resolves.toEqual({ status: 'coparent-account' });
    expect(ops.deleteAccountData).not.toHaveBeenCalled();
    expect(ops.deleteOwnedHousehold).not.toHaveBeenCalled();
    expect(ops.saveDeletionFeedback).not.toHaveBeenCalled();
  });

  it('protects an owner household that has another active adult', async () => {
    const ops = operations({
      findOwnedHousehold: vi.fn().mockResolvedValue({ _id: householdId }),
      hasOtherAcceptedMemberships: vi.fn().mockResolvedValue(true)
    });
    await expect(
      requestAccountDeletion(
        userId,
        requestInput,
        undefined,
        dependencies(ops)
      )
    ).resolves.toEqual({ status: 'shared-household' });
    expect(ops.deleteAccountData).not.toHaveBeenCalled();
    expect(ops.deleteOwnedHousehold).not.toHaveBeenCalled();
    expect(ops.saveDeletionFeedback).not.toHaveBeenCalled();
  });

  it('requires household ownership when household scope is selected', async () => {
    const ops = operations();
    await expect(
      requestAccountDeletion(
        userId,
        { ...requestInput, scope: 'household' },
        undefined,
        dependencies(ops)
      )
    ).resolves.toEqual({ status: 'household-owner-required' });
    expect(ops.deleteAccountData).not.toHaveBeenCalled();
  });

  it('treats a missing account as already deleted and guards concurrent deletion', async () => {
    const missingAccount = dependencies(operations(), {
      findAccount: vi.fn().mockResolvedValue(null)
    });
    await expect(
      requestAccountDeletion(userId, requestInput, undefined, missingAccount)
    ).resolves.toEqual({ status: 'already-deleted' });
    expect(missingAccount.withTransaction).not.toHaveBeenCalled();

    const concurrentOps = operations({
      deleteAccountData: vi.fn().mockResolvedValue(false)
    });
    await expect(
      requestAccountDeletion(
        userId,
        requestInput,
        undefined,
        dependencies(concurrentOps)
      )
    ).resolves.toEqual({ status: 'already-deleted' });
    expect(concurrentOps.deleteOwnedHousehold).not.toHaveBeenCalled();
  });

  it('requires fresh authentication if credentials changed before deletion commits', async () => {
    const changedAccount = account({ passwordHash: 'new-synthetic-hash' });
    const ops = operations({
      findAccount: vi.fn().mockResolvedValue(changedAccount)
    });
    await expect(
      requestAccountDeletion(
        userId,
        requestInput,
        undefined,
        dependencies(ops)
      )
    ).resolves.toEqual({ status: 'reauthentication-required' });
    expect(ops.deleteAccountData).not.toHaveBeenCalled();
  });
});
