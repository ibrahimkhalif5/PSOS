import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import {
  PASSWORD_RESET_REQUEST_COOLDOWN_MS,
  completePasswordReset,
  requestPasswordReset,
  type PasswordResetAccount,
  type PasswordResetDependencies,
  type PasswordResetOperations
} from './passwordReset.js';

const now = new Date('2026-12-01T12:00:00.000Z');
const userId = new Types.ObjectId('65f1a4b2c3d4e5f678901234');
const account: PasswordResetAccount = {
  _id: userId,
  email: 'parent@example.test',
  registrationMethod: 'email_password',
  emailVerifiedAt: now
};
const rawToken = Buffer.alloc(32, 7).toString('base64url');
const tokenHash = createHash('sha256').update(rawToken).digest('hex');
const challenge = {
  _id: new Types.ObjectId('65f1a4b2c3d4e5f678901235'),
  user: userId,
  expiresAt: new Date(now.getTime() + 30 * 60 * 1_000),
  consumedAt: null
};

function makeOperations(
  overrides: Partial<PasswordResetOperations> = {}
): PasswordResetOperations {
  return {
    findChallengeByHash: vi.fn(async () => challenge),
    consumeChallenge: vi.fn(async () => true),
    updatePasswordHash: vi.fn(async () => true),
    invalidateUserSessions: vi.fn(async () => undefined),
    ...overrides
  };
}

function makeDependencies(
  overrides: Partial<PasswordResetDependencies> = {},
  operations = makeOperations()
) {
  const dependencies: PasswordResetDependencies = {
    now: () => new Date(now),
    getLifetimeMs: () => 30 * 60 * 1_000,
    findAccount: async () => account,
    hasRecentRequest: async () => false,
    consumeExistingChallenges: async () => undefined,
    persistToken: async () => undefined,
    sendEmail: async () => undefined,
    hashPassword: async () => 'synthetic-password-hash',
    withTransaction: (operation) => operation(operations),
    ...overrides
  };
  return { dependencies, operations };
}

describe('requestPasswordReset', () => {
  it('does not issue tokens or send email for unknown, unverified, or Google accounts', async () => {
    for (const ineligibleAccount of [
      null,
      { ...account, emailVerifiedAt: null },
      { ...account, registrationMethod: 'google' as const }
    ]) {
      const persistToken = vi.fn<PasswordResetDependencies['persistToken']>(
        async () => undefined
      );
      const sendEmail = vi.fn<PasswordResetDependencies['sendEmail']>(
        async () => undefined
      );
      const { dependencies } = makeDependencies({
        findAccount: async () => ineligibleAccount,
        persistToken,
        sendEmail
      });

      await requestPasswordReset('parent@example.test', dependencies);

      expect(persistToken).not.toHaveBeenCalled();
      expect(sendEmail).not.toHaveBeenCalled();
    }
  });

  it('stores only a SHA-256 token hash and emails the raw token once', async () => {
    const persistToken = vi.fn<PasswordResetDependencies['persistToken']>(
      async () => undefined
    );
    const sendEmail = vi.fn<PasswordResetDependencies['sendEmail']>(
      async () => undefined
    );
    const consumeExistingChallenges = vi.fn(async () => undefined);
    const { dependencies } = makeDependencies({
      persistToken,
      sendEmail,
      consumeExistingChallenges
    });

    await requestPasswordReset(account.email, dependencies);

    expect(consumeExistingChallenges).toHaveBeenCalledWith(userId, now);
    expect(persistToken).toHaveBeenCalledOnce();
    const savedToken = persistToken.mock.calls[0]?.[0];
    expect(savedToken?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(savedToken?.tokenHash).not.toBe(rawToken);
    expect(savedToken?.expiresAt).toEqual(
      new Date(now.getTime() + 30 * 60 * 1_000)
    );
    expect(sendEmail).toHaveBeenCalledOnce();
    expect(sendEmail.mock.calls[0]).toEqual([account.email, expect.any(String)]);
    expect(
      createHash('sha256').update(sendEmail.mock.calls[0]?.[1] ?? '').digest('hex')
    ).toBe(savedToken?.tokenHash);
  });

  it('honors the per-account request cooldown', async () => {
    const persistToken = vi.fn<PasswordResetDependencies['persistToken']>(
      async () => undefined
    );
    const sendEmail = vi.fn<PasswordResetDependencies['sendEmail']>(
      async () => undefined
    );
    const hasRecentRequest = vi.fn(async () => true);
    const { dependencies } = makeDependencies({
      hasRecentRequest,
      persistToken,
      sendEmail
    });

    await requestPasswordReset(account.email, dependencies);

    expect(hasRecentRequest).toHaveBeenCalledWith(
      userId,
      new Date(now.getTime() - PASSWORD_RESET_REQUEST_COOLDOWN_MS)
    );
    expect(persistToken).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('completePasswordReset', () => {
  it('rejects a noncompliant password before hashing or consuming a valid reset token', async () => {
    const hashPassword = vi.fn(async () => 'synthetic-password-hash');
    const { dependencies, operations } = makeDependencies({ hashPassword });

    await expect(
      completePasswordReset(rawToken, 'letters123', dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });

    expect(hashPassword).not.toHaveBeenCalled();
    expect(operations.consumeChallenge).not.toHaveBeenCalled();
    expect(operations.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('atomically updates the password and invalidates every session', async () => {
    const operations = makeOperations();
    const hashPassword = vi.fn<PasswordResetDependencies['hashPassword']>(
      async () => 'new-synthetic-password-hash'
    );
    const withTransactionSpy = vi.fn();
    const withTransaction: PasswordResetDependencies['withTransaction'] =
      async <T>(
        operation: (value: PasswordResetOperations) => Promise<T>
      ): Promise<T> => {
        withTransactionSpy();
        return operation(operations);
      };
    const { dependencies } = makeDependencies({
      hashPassword,
      withTransaction
    }, operations);

    await expect(
      completePasswordReset(rawToken, 'new-password-63', dependencies)
    ).resolves.toEqual({ status: 'reset' });

    expect(operations.findChallengeByHash).toHaveBeenCalledWith(tokenHash);
    expect(operations.consumeChallenge).toHaveBeenCalledWith(
      challenge._id,
      tokenHash,
      now
    );
    expect(hashPassword).toHaveBeenCalledWith('new-password-63');
    expect(operations.updatePasswordHash).toHaveBeenCalledWith(
      userId,
      'new-synthetic-password-hash'
    );
    expect(operations.invalidateUserSessions).toHaveBeenCalledWith(userId);
    expect(withTransactionSpy).toHaveBeenCalledOnce();
  });

  it.each([
    ['expired', { ...challenge, expiresAt: new Date(now.getTime() - 1) }],
    ['already used', { ...challenge, consumedAt: now }]
  ])('rejects an %s challenge without changing credentials or sessions', async (_label, value) => {
    const operations = makeOperations({
      findChallengeByHash: async () => value
    });
    const { dependencies } = makeDependencies({}, operations);

    await expect(
      completePasswordReset(rawToken, 'new-password-63', dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(operations.consumeChallenge).not.toHaveBeenCalled();
    expect(operations.updatePasswordHash).not.toHaveBeenCalled();
    expect(operations.invalidateUserSessions).not.toHaveBeenCalled();
  });

  it('rejects malformed or replayed tokens without updating the password', async () => {
    const operations = makeOperations({
      consumeChallenge: async () => false
    });
    const { dependencies } = makeDependencies({}, operations);

    await expect(
      completePasswordReset('malformed-token', 'new-password-63', dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    await expect(
      completePasswordReset(rawToken, 'new-password-63', dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(operations.updatePasswordHash).not.toHaveBeenCalled();
    expect(operations.invalidateUserSessions).not.toHaveBeenCalled();
  });
});
