import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import { getEmailVerificationTokenLifetimeMs } from '../config/env.js';
import type {
  EmailVerificationAccount,
  EmailVerificationTokenDependencies,
  NewEmailVerificationToken
} from './emailVerificationTokens.js';
import {
  createEmailVerificationChallenge,
  EmailAlreadyVerifiedError,
  EmailVerificationPersistenceError
} from './emailVerificationTokens.js';

const fixedNow = new Date('2026-11-25T12:00:00.000Z');
const unverifiedAccount: EmailVerificationAccount = {
  _id: new Types.ObjectId(),
  emailVerifiedAt: null
};

function makeDependencies(
  overrides: Partial<EmailVerificationTokenDependencies> = {}
) {
  const getLifetimeMs = vi.fn(() => 30 * 60 * 1_000);
  const now = vi.fn(() => new Date(fixedNow));
  const persistToken = vi.fn(async (_token: NewEmailVerificationToken) => undefined);
  const dependencies: EmailVerificationTokenDependencies = {
    getLifetimeMs,
    now,
    persistToken,
    ...overrides
  };

  return { dependencies, getLifetimeMs, now, persistToken };
}

describe('email verification token service', () => {
  it('generates a URL-safe token and persists only its SHA-256 hash', async () => {
    const mocks = makeDependencies();

    const challenge = await createEmailVerificationChallenge(
      unverifiedAccount,
      mocks.dependencies
    );

    expect(challenge.rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(challenge.rawToken, 'base64url')).toHaveLength(32);
    expect(challenge.expiresAt).toEqual(new Date(fixedNow.getTime() + 30 * 60 * 1_000));
    expect(challenge).not.toHaveProperty('tokenHash');
    expect(mocks.persistToken).toHaveBeenCalledTimes(1);

    const saved = mocks.persistToken.mock.calls[0]?.[0];
    expect(saved).toMatchObject({
      user: unverifiedAccount._id,
      tokenHash: createHash('sha256').update(challenge.rawToken).digest('hex'),
      consumedAt: null
    });
    expect(saved?.tokenHash).not.toBe(challenge.rawToken);
    expect(saved?.createdAt).toEqual(fixedNow);
    expect(saved?.expiresAt).toEqual(challenge.expiresAt);
    expect(saved).not.toHaveProperty('rawToken');
  });

  it('generates different tokens for separate challenges', async () => {
    const mocks = makeDependencies();

    const first = await createEmailVerificationChallenge(
      unverifiedAccount,
      mocks.dependencies
    );
    const second = await createEmailVerificationChallenge(
      unverifiedAccount,
      mocks.dependencies
    );

    expect(first.rawToken).not.toBe(second.rawToken);
    expect(mocks.persistToken).toHaveBeenCalledTimes(2);
  });

  it('does not issue a challenge to an already-verified account', async () => {
    const mocks = makeDependencies();
    const verifiedAccount: EmailVerificationAccount = {
      ...unverifiedAccount,
      emailVerifiedAt: fixedNow
    };

    await expect(
      createEmailVerificationChallenge(verifiedAccount, mocks.dependencies)
    ).rejects.toBeInstanceOf(EmailAlreadyVerifiedError);
    expect(mocks.getLifetimeMs).not.toHaveBeenCalled();
    expect(mocks.persistToken).not.toHaveBeenCalled();
  });

  it('rejects invalid configured lifetimes without persisting', async () => {
    const invalidLifetimes = [0, -1, 1.5];

    for (const lifetimeMs of invalidLifetimes) {
      const mocks = makeDependencies({
        getLifetimeMs: () => lifetimeMs
      });

      await expect(
        createEmailVerificationChallenge(unverifiedAccount, mocks.dependencies)
      ).rejects.toThrow('positive safe integer');
      expect(mocks.persistToken).not.toHaveBeenCalled();
    }

    const outOfDateRange = makeDependencies({
      getLifetimeMs: () => Number.MAX_SAFE_INTEGER
    });
    await expect(
      createEmailVerificationChallenge(unverifiedAccount, outOfDateRange.dependencies)
    ).rejects.toThrow('valid dates');
    expect(outOfDateRange.persistToken).not.toHaveBeenCalled();
  });

  it('rejects an invalid clock result without persisting', async () => {
    const mocks = makeDependencies({
      now: () => new Date(Number.NaN)
    });

    await expect(
      createEmailVerificationChallenge(unverifiedAccount, mocks.dependencies)
    ).rejects.toThrow('valid dates');
    expect(mocks.persistToken).not.toHaveBeenCalled();
  });

  it('sanitizes persistence failures instead of exposing stored token material', async () => {
    let persistedHash = '';
    const mocks = makeDependencies({
      persistToken: async (token) => {
        persistedHash = token.tokenHash;
        throw new Error(`Database failure for ${token.tokenHash}`);
      }
    });

    const result = createEmailVerificationChallenge(
      unverifiedAccount,
      mocks.dependencies
    );

    const error = await result.catch((caught: unknown) => caught);

    expect(error).toMatchObject({
      name: 'EmailVerificationPersistenceError',
      message: 'Unable to persist the email verification challenge.'
    });
    expect(persistedHash).not.toBe('');
    if (!(error instanceof Error)) throw new Error('Expected a persistence error.');
    expect(error.message).not.toContain(persistedHash);
  });
});

describe('email verification token lifetime configuration', () => {
  it('requires a configured positive whole number of seconds', () => {
    expect(() => getEmailVerificationTokenLifetimeMs({})).toThrow('must be configured');
    expect(() =>
      getEmailVerificationTokenLifetimeMs({
        EMAIL_VERIFICATION_TOKEN_TTL_SECONDS: '0'
      })
    ).toThrow('positive whole number');
    expect(() =>
      getEmailVerificationTokenLifetimeMs({
        EMAIL_VERIFICATION_TOKEN_TTL_SECONDS: '1.5'
      })
    ).toThrow('positive whole number');
  });

  it('converts an explicit valid lifetime to milliseconds without a default', () => {
    expect(
      getEmailVerificationTokenLifetimeMs({
        EMAIL_VERIFICATION_TOKEN_TTL_SECONDS: '900'
      })
    ).toBe(900_000);
  });
});
