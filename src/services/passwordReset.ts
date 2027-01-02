import { createHash, randomBytes } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';
import {
  getPasswordResetTokenLifetimeMs
} from '../config/env.js';
import { PasswordResetTokenModel } from '../models/PasswordResetToken.js';
import { UserModel, type RegistrationMethod } from '../models/User.js';
import { hashPassword } from './passwordHasher.js';
import { sendPasswordResetEmail } from './passwordResetEmail.js';
import { getPasswordValidationError } from '../validation/password.js';
import { isValidVerificationTokenFormat } from '../validation/verifyEmail.js';

export const PASSWORD_RESET_REQUEST_COOLDOWN_MS = 60_000;

export interface PasswordResetAccount {
  _id: Types.ObjectId;
  email: string;
  registrationMethod: RegistrationMethod;
  emailVerifiedAt: Date | null;
}

export interface NewPasswordResetToken {
  user: Types.ObjectId;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: null;
}

export interface PasswordResetChallenge {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface PasswordResetOperations {
  findChallengeByHash: (
    tokenHash: string
  ) => Promise<PasswordResetChallenge | null>;
  consumeChallenge: (
    challengeId: Types.ObjectId,
    tokenHash: string,
    now: Date
  ) => Promise<boolean>;
  updatePasswordHash: (
    userId: Types.ObjectId,
    passwordHash: string
  ) => Promise<boolean>;
  invalidateUserSessions: (userId: Types.ObjectId) => Promise<void>;
}

export interface PasswordResetDependencies {
  now: () => Date;
  getLifetimeMs: () => number;
  findAccount: (email: string) => Promise<PasswordResetAccount | null>;
  hasRecentRequest: (
    userId: Types.ObjectId,
    createdAfter: Date
  ) => Promise<boolean>;
  consumeExistingChallenges: (
    userId: Types.ObjectId,
    now: Date
  ) => Promise<void>;
  persistToken: (token: NewPasswordResetToken) => Promise<void>;
  sendEmail: (email: string, rawToken: string) => Promise<void>;
  hashPassword: (password: string) => Promise<string>;
  withTransaction: <T>(
    operation: (operations: PasswordResetOperations) => Promise<T>
  ) => Promise<T>;
}

export type CompletePasswordResetResult =
  | { status: 'reset' }
  | { status: 'invalid-token' };

class AbortPasswordReset extends Error {}

export class PasswordResetServiceError extends Error {
  constructor() {
    super('Password reset could not be completed.');
    this.name = 'PasswordResetServiceError';
  }
}

function createMongoOperations(
  session: ClientSession
): PasswordResetOperations {
  return {
    findChallengeByHash: async (tokenHash) =>
      PasswordResetTokenModel.findOne({ tokenHash })
        .select('user expiresAt consumedAt')
        .session(session)
        .lean()
        .exec(),
    consumeChallenge: async (challengeId, tokenHash, now) => {
      const consumed = await PasswordResetTokenModel.findOneAndUpdate(
        {
          _id: challengeId,
          tokenHash,
          consumedAt: null,
          expiresAt: { $gt: now }
        },
        { $set: { consumedAt: now } },
        { new: true, session }
      )
        .select('_id')
        .lean()
        .exec();
      return consumed !== null;
    },
    updatePasswordHash: async (userId, passwordHash) => {
      const update = await UserModel.updateOne(
        { _id: userId, registrationMethod: 'email_password' },
        { $set: { passwordHash } },
        { session, runValidators: true }
      ).exec();
      return update.matchedCount === 1;
    },
    invalidateUserSessions: async (userId) => {
      const serializedUserId = JSON.stringify(userId.toString());
      const userSessionPattern = new RegExp(
        `"userId"\\s*:\\s*${serializedUserId}(?=[,}])`
      );
      await mongoose.connection
        .collection('sessions')
        .deleteMany({ session: userSessionPattern }, { session });
    }
  };
}

const defaultDependencies: PasswordResetDependencies = {
  now: () => new Date(),
  getLifetimeMs: () => getPasswordResetTokenLifetimeMs(),
  findAccount: async (email) =>
    UserModel.findOne({
      email,
      registrationMethod: 'email_password',
      emailVerifiedAt: { $ne: null }
    })
      .select('_id email registrationMethod emailVerifiedAt')
      .lean()
      .exec(),
  hasRecentRequest: async (userId, createdAfter) =>
    (await PasswordResetTokenModel.exists({
      user: userId,
      createdAt: { $gt: createdAfter }
    }).exec()) !== null,
  consumeExistingChallenges: async (userId, now) => {
    await PasswordResetTokenModel.updateMany(
      { user: userId, consumedAt: null },
      { $set: { consumedAt: now } }
    ).exec();
  },
  persistToken: async (token) => {
    await PasswordResetTokenModel.create(token);
  },
  sendEmail: sendPasswordResetEmail,
  hashPassword,
  withTransaction: (operation) =>
    mongoose.connection.transaction((session) =>
      operation(createMongoOperations(session))
    )
};

const inFlightUserIds = new Set<string>();

export async function requestPasswordReset(
  email: string,
  dependencies: PasswordResetDependencies = defaultDependencies
): Promise<void> {
  const account = await dependencies.findAccount(email);
  if (
    !account ||
    account.registrationMethod !== 'email_password' ||
    !(account.emailVerifiedAt instanceof Date)
  ) {
    return;
  }

  const userId = account._id.toString();
  if (inFlightUserIds.has(userId)) return;
  inFlightUserIds.add(userId);

  try {
    const now = dependencies.now();
    const lifetimeMs = dependencies.getLifetimeMs();
    const expiresAt = new Date(now.getTime() + lifetimeMs);
    if (
      !Number.isFinite(now.getTime()) ||
      !Number.isSafeInteger(lifetimeMs) ||
      lifetimeMs <= 0 ||
      !Number.isFinite(expiresAt.getTime())
    ) {
      throw new RangeError('Password reset token time configuration is invalid.');
    }

    const createdAfter = new Date(
      now.getTime() - PASSWORD_RESET_REQUEST_COOLDOWN_MS
    );
    if (await dependencies.hasRecentRequest(account._id, createdAfter)) return;

    await dependencies.consumeExistingChallenges(account._id, now);
    const rawToken = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256')
      .update(rawToken, 'utf8')
      .digest('hex');
    await dependencies.persistToken({
      user: account._id,
      tokenHash,
      createdAt: now,
      expiresAt,
      consumedAt: null
    });
    await dependencies.sendEmail(account.email, rawToken);
  } finally {
    inFlightUserIds.delete(userId);
  }
}

export async function completePasswordReset(
  rawToken: string,
  newPassword: string,
  dependencies: PasswordResetDependencies = defaultDependencies
): Promise<CompletePasswordResetResult> {
  if (
    !isValidVerificationTokenFormat(rawToken) ||
    getPasswordValidationError(newPassword)
  ) {
    return { status: 'invalid-token' };
  }

  const now = dependencies.now();
  if (!Number.isFinite(now.getTime())) throw new PasswordResetServiceError();
  const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');

  try {
    const passwordHash = await dependencies.hashPassword(newPassword);
    return await dependencies.withTransaction(async (operations) => {
      const challenge = await operations.findChallengeByHash(tokenHash);
      if (
        !challenge ||
        challenge.consumedAt !== null ||
        challenge.expiresAt.getTime() <= now.getTime()
      ) {
        return { status: 'invalid-token' };
      }

      const consumed = await operations.consumeChallenge(
        challenge._id,
        tokenHash,
        now
      );
      if (!consumed) return { status: 'invalid-token' };

      const passwordUpdated = await operations.updatePasswordHash(
        challenge.user,
        passwordHash
      );
      if (!passwordUpdated) throw new AbortPasswordReset();

      await operations.invalidateUserSessions(challenge.user);
      return { status: 'reset' };
    });
  } catch (error: unknown) {
    if (error instanceof AbortPasswordReset) return { status: 'invalid-token' };
    throw new PasswordResetServiceError();
  }
}
