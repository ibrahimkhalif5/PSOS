import { createHash } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';
import { EmailVerificationTokenModel } from '../models/EmailVerificationToken.js';
import { UserModel } from '../models/User.js';
import { isValidVerificationTokenFormat } from '../validation/verifyEmail.js';

export interface VerificationChallenge {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface VerificationTransactionOperations {
  findChallengeByHash: (tokenHash: string) => Promise<VerificationChallenge | null>;
  consumeChallenge: (
    challengeId: Types.ObjectId,
    tokenHash: string,
    now: Date
  ) => Promise<boolean>;
  markUserVerified: (userId: Types.ObjectId, now: Date) => Promise<boolean>;
}

export interface VerifyEmailDependencies {
  now: () => Date;
  withTransaction: <T>(
    operation: (operations: VerificationTransactionOperations) => Promise<T>
  ) => Promise<T>;
}

export type VerifyEmailResult =
  | { status: 'verified' }
  | { status: 'invalid-token' };

export class EmailVerificationServiceError extends Error {
  constructor() {
    super('Email verification could not be completed.');
    this.name = 'EmailVerificationServiceError';
  }
}

class AbortVerification extends Error {}

function createMongoOperations(
  session: ClientSession
): VerificationTransactionOperations {
  return {
    findChallengeByHash: async (tokenHash) => {
      return EmailVerificationTokenModel.findOne({ tokenHash })
        .select('user expiresAt consumedAt')
        .session(session)
        .lean()
        .exec();
    },
    consumeChallenge: async (challengeId, tokenHash, now) => {
      const consumed = await EmailVerificationTokenModel.findOneAndUpdate(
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
    markUserVerified: async (userId, now) => {
      const update = await UserModel.updateOne(
        { _id: userId, emailVerifiedAt: null },
        { $set: { emailVerifiedAt: now } },
        { session }
      ).exec();

      return update.matchedCount === 1;
    }
  };
}

const defaultDependencies: VerifyEmailDependencies = {
  now: () => new Date(),
  withTransaction: (operation) =>
    mongoose.connection.transaction((session) =>
      operation(createMongoOperations(session))
    )
};

export async function verifyEmailToken(
  rawToken: string,
  dependencies: VerifyEmailDependencies = defaultDependencies
): Promise<VerifyEmailResult> {
  if (!isValidVerificationTokenFormat(rawToken)) {
    return { status: 'invalid-token' };
  }

  const now = dependencies.now();
  if (!Number.isFinite(now.getTime())) {
    throw new EmailVerificationServiceError();
  }

  const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');

  try {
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

      const userVerified = await operations.markUserVerified(challenge.user, now);
      if (!userVerified) throw new AbortVerification();

      return { status: 'verified' };
    });
  } catch (error: unknown) {
    if (error instanceof AbortVerification) {
      return { status: 'invalid-token' };
    }
    throw new EmailVerificationServiceError();
  }
}
