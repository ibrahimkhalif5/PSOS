import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type {
  VerificationChallenge,
  VerificationTransactionOperations,
  VerifyEmailDependencies
} from './verifyEmail.js';
import {
  EmailVerificationServiceError,
  verifyEmailToken
} from './verifyEmail.js';

const rawToken = Buffer.alloc(32, 7).toString('base64url');
const tokenHash = createHash('sha256').update(rawToken).digest('hex');
const now = new Date('2026-11-25T12:00:00.000Z');
const userId = new Types.ObjectId();
const challengeId = new Types.ObjectId();

interface FixtureOptions {
  expiresAt?: Date;
  consumedAt?: Date | null;
  userExists?: boolean;
  userAlreadyVerified?: boolean;
  findChallenge?: boolean;
}

function makeFixture(options: FixtureOptions = {}) {
  let state = {
    consumedAt: options.consumedAt ?? null,
    emailVerifiedAt: options.userAlreadyVerified ? now : null,
    userExists: options.userExists ?? true
  };
  const challenge: VerificationChallenge = {
    _id: challengeId,
    user: userId,
    expiresAt: options.expiresAt ?? new Date(now.getTime() + 60_000),
    consumedAt: state.consumedAt
  };
  const findChallengeByHash = vi.fn(async (hash: string) => {
      if (options.findChallenge === false || hash !== tokenHash) return null;
      return { ...challenge, consumedAt: state.consumedAt };
  });
  const consumeChallenge = vi.fn(
    async (id: Types.ObjectId, hash: string, consumedAt: Date) => {
      if (
        id.toString() !== challengeId.toString() ||
        hash !== tokenHash ||
        state.consumedAt !== null ||
        challenge.expiresAt <= consumedAt
      ) {
        return false;
      }
      state = { ...state, consumedAt };
      return true;
    }
  );
  const markUserVerified = vi.fn(async (id: Types.ObjectId, verifiedAt: Date) => {
      if (
        id.toString() !== userId.toString() ||
        !state.userExists ||
        state.emailVerifiedAt !== null
      ) {
        return false;
      }
      state = { ...state, emailVerifiedAt: verifiedAt };
      return true;
  });
  const operations: VerificationTransactionOperations = {
    findChallengeByHash,
    consumeChallenge,
    markUserVerified
  };
  let transactionCount = 0;
  const withTransaction: VerifyEmailDependencies['withTransaction'] = async <T>(
    operation: (ops: VerificationTransactionOperations) => Promise<T>
  ) => {
    transactionCount += 1;
    const previousState = { ...state };
    try {
      return await operation(operations);
    } catch (error: unknown) {
      state = previousState;
      throw error;
    }
  };
  const dependencies: VerifyEmailDependencies = {
    now: () => new Date(now),
    withTransaction
  };

  return {
    dependencies,
    operations,
    findChallengeByHash,
    consumeChallenge,
    markUserVerified,
    getTransactionCount: () => transactionCount,
    getState: () => state
  };
}

describe('verifyEmailToken service', () => {
  it('consumes a valid challenge and marks its user verified in one transaction', async () => {
    const fixture = makeFixture();

    await expect(
      verifyEmailToken(rawToken, fixture.dependencies)
    ).resolves.toEqual({ status: 'verified' });

    expect(fixture.getTransactionCount()).toBe(1);
    expect(fixture.findChallengeByHash).toHaveBeenCalledWith(tokenHash);
    expect(fixture.consumeChallenge).toHaveBeenCalledWith(
      challengeId,
      tokenHash,
      now
    );
    expect(fixture.markUserVerified).toHaveBeenCalledWith(userId, now);
    expect(fixture.getState()).toEqual({
      consumedAt: now,
      emailVerifiedAt: now,
      userExists: true
    });
  });

  it('rejects unknown, expired, and consumed tokens generically', async () => {
    const unknown = makeFixture({ findChallenge: false });
    const expired = makeFixture({ expiresAt: new Date(now.getTime() - 1) });
    const consumed = makeFixture({ consumedAt: new Date(now.getTime() - 1) });

    await expect(
      verifyEmailToken(rawToken, unknown.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    await expect(
      verifyEmailToken(rawToken, expired.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    await expect(
      verifyEmailToken(rawToken, consumed.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(expired.consumeChallenge).not.toHaveBeenCalled();
    expect(consumed.consumeChallenge).not.toHaveBeenCalled();
  });

  it('rejects malformed raw tokens without starting a transaction', async () => {
    const fixture = makeFixture();

    await expect(
      verifyEmailToken('not-a-token', fixture.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(fixture.getTransactionCount()).toBe(0);
  });

  it('does not verify missing or already-verified users and rolls back consumption', async () => {
    const missingUser = makeFixture({ userExists: false });
    const verifiedUser = makeFixture({ userAlreadyVerified: true });

    await expect(
      verifyEmailToken(rawToken, missingUser.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    await expect(
      verifyEmailToken(rawToken, verifiedUser.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });

    expect(missingUser.getState().consumedAt).toBeNull();
    expect(verifiedUser.getState().consumedAt).toBeNull();
  });

  it('allows only one successful use when two attempts race', async () => {
    const fixture = makeFixture();

    const outcomes = await Promise.all([
      verifyEmailToken(rawToken, fixture.dependencies),
      verifyEmailToken(rawToken, fixture.dependencies)
    ]);

    expect(outcomes.filter((outcome) => outcome.status === 'verified')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'invalid-token')).toHaveLength(1);
    expect(fixture.markUserVerified).toHaveBeenCalledTimes(1);
  });

  it('returns a safe error and rolls back when token consumption fails', async () => {
    const fixture = makeFixture({
      findChallenge: true
    });
    fixture.consumeChallenge.mockRejectedValue(
      new Error(`database failure: ${tokenHash}`)
    );

    await expect(
      verifyEmailToken(rawToken, fixture.dependencies)
    ).rejects.toMatchObject({
      name: 'EmailVerificationServiceError',
      message: 'Email verification could not be completed.'
    });
    expect(fixture.getState().consumedAt).toBeNull();
  });

  it('returns a safe error and rolls back when the User update fails', async () => {
    const fixture = makeFixture();
    fixture.markUserVerified.mockRejectedValue(
      new Error(`database failure: ${tokenHash}`)
    );

    await expect(
      verifyEmailToken(rawToken, fixture.dependencies)
    ).rejects.toBeInstanceOf(EmailVerificationServiceError);
    expect(fixture.getState().consumedAt).toBeNull();
    expect(fixture.getState().emailVerifiedAt).toBeNull();
  });

  it('does not leak token material in service failures', async () => {
    const fixture = makeFixture();
    const dependencies: VerifyEmailDependencies = {
      ...fixture.dependencies,
      withTransaction: async () => {
        throw new Error(`transaction failed: ${rawToken} ${tokenHash}`);
      }
    };

    await expect(
      verifyEmailToken(rawToken, dependencies)
    ).rejects.toMatchObject({
      message: 'Email verification could not be completed.'
    });
  });
});
