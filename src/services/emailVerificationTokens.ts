import { createHash, randomBytes } from 'node:crypto';
import { Types } from 'mongoose';
import { getEmailVerificationTokenLifetimeMs } from '../config/env.js';
import {
  EmailVerificationTokenModel,
  type EmailVerificationToken
} from '../models/EmailVerificationToken.js';
import type { User } from '../models/User.js';

export interface EmailVerificationAccount {
  _id: Types.ObjectId;
  emailVerifiedAt: User['emailVerifiedAt'];
}

export type NewEmailVerificationToken = Pick<
  EmailVerificationToken,
  'user' | 'tokenHash' | 'createdAt' | 'expiresAt' | 'consumedAt'
>;

export interface EmailVerificationTokenDependencies {
  getLifetimeMs: () => number;
  now: () => Date;
  persistToken: (token: NewEmailVerificationToken) => Promise<void>;
}

export class EmailAlreadyVerifiedError extends Error {
  constructor() {
    super('Email address is already verified.');
    this.name = 'EmailAlreadyVerifiedError';
  }
}

export class EmailVerificationPersistenceError extends Error {
  constructor() {
    super('Unable to persist the email verification challenge.');
    this.name = 'EmailVerificationPersistenceError';
  }
}

const defaultDependencies: EmailVerificationTokenDependencies = {
  getLifetimeMs: () => getEmailVerificationTokenLifetimeMs(),
  now: () => new Date(),
  persistToken: async (token) => {
    await EmailVerificationTokenModel.create(token);
  }
};

export async function createEmailVerificationChallenge(
  account: EmailVerificationAccount,
  dependencies: EmailVerificationTokenDependencies = defaultDependencies
): Promise<{ rawToken: string; expiresAt: Date }> {
  if (account.emailVerifiedAt !== null) {
    throw new EmailAlreadyVerifiedError();
  }

  const lifetimeMs = dependencies.getLifetimeMs();
  if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs <= 0) {
    throw new RangeError('Token lifetime must be a positive safe integer in milliseconds.');
  }

  const createdAt = dependencies.now();
  const createdAtMs = createdAt.getTime();
  const expiresAtMs = createdAtMs + lifetimeMs;
  const expiresAt = new Date(expiresAtMs);
  if (!Number.isFinite(createdAtMs) || !Number.isFinite(expiresAt.getTime())) {
    throw new RangeError('Token creation time and expiration must be valid dates.');
  }

  const rawToken = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');

  try {
    await dependencies.persistToken({
      user: account._id,
      tokenHash,
      createdAt: new Date(createdAtMs),
      expiresAt,
      consumedAt: null
    });
  } catch {
    throw new EmailVerificationPersistenceError();
  }

  return { rawToken, expiresAt };
}
