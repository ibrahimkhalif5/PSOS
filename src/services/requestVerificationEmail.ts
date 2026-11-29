import { Types } from 'mongoose';
import { EmailVerificationTokenModel } from '../models/EmailVerificationToken.js';
import { UserModel } from '../models/User.js';
import {
  createEmailVerificationChallenge,
  type EmailVerificationAccount
} from './emailVerificationTokens.js';
import { sendVerificationEmail } from './verificationEmail.js';

export const VERIFICATION_RESEND_COOLDOWN_MS = 60_000;

export interface VerificationEmailRecipient extends EmailVerificationAccount {
  email: string;
}

export interface RequestVerificationEmailDependencies {
  findRecipient: (email: string) => Promise<VerificationEmailRecipient | null>;
  hasRecentChallenge: (
    userId: Types.ObjectId,
    createdAfter: Date,
    now: Date
  ) => Promise<boolean>;
  createChallenge: (
    recipient: VerificationEmailRecipient
  ) => Promise<{ rawToken: string }>;
  sendEmail: (email: string, rawToken: string) => Promise<void>;
  now: () => Date;
}

const inFlightUserIds = new Set<string>();

const defaultDependencies: RequestVerificationEmailDependencies = {
  findRecipient: async (email) =>
    UserModel.findOne({ email })
      .select('_id email emailVerifiedAt')
      .lean()
      .exec(),
  hasRecentChallenge: async (userId, createdAfter, now) =>
    (await EmailVerificationTokenModel.exists({
      user: userId,
      consumedAt: null,
      createdAt: { $gt: createdAfter },
      expiresAt: { $gt: now }
    }).exec()) !== null,
  createChallenge: (recipient) =>
    createEmailVerificationChallenge(recipient),
  sendEmail: sendVerificationEmail,
  now: () => new Date()
};

export async function requestVerificationEmail(
  email: string,
  dependencies: RequestVerificationEmailDependencies = defaultDependencies
): Promise<void> {
  const recipient = await dependencies.findRecipient(email);
  if (!recipient || recipient.emailVerifiedAt !== null) return;

  const userId = recipient._id.toString();
  if (inFlightUserIds.has(userId)) return;
  inFlightUserIds.add(userId);

  try {
    const now = dependencies.now();
    if (!Number.isFinite(now.getTime())) {
      throw new Error('Verification email clock returned an invalid date.');
    }

    const createdAfter = new Date(
      now.getTime() - VERIFICATION_RESEND_COOLDOWN_MS
    );
    if (await dependencies.hasRecentChallenge(recipient._id, createdAfter, now)) {
      return;
    }

    const challenge = await dependencies.createChallenge(recipient);
    await dependencies.sendEmail(recipient.email, challenge.rawToken);
  } finally {
    inFlightUserIds.delete(userId);
  }
}
