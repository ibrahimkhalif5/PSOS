import mongoose, { Types, type ClientSession } from 'mongoose';
import { CalendarConnectionModel } from '../models/CalendarConnection.js';
import {
  AccountDeletionFeedbackModel,
  type AccountDeletionFeedback
} from '../models/AccountDeletionFeedback.js';
import { EmailVerificationTokenModel } from '../models/EmailVerificationToken.js';
import { FamilyMemberModel } from '../models/FamilyMember.js';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { HouseholdInvitationModel } from '../models/HouseholdInvitation.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import { HouseholdModel } from '../models/Household.js';
import { PasswordResetTokenModel } from '../models/PasswordResetToken.js';
import { SummaryPreferencesModel } from '../models/SummaryPreferences.js';
import { UserModel, type RegistrationMethod } from '../models/User.js';
import { accountDeletionRecentAuthenticationWindowMs } from '../types/accountDeletion.js';
import type { AccountDeletionRequestInput } from '../validation/accountDeletion.js';
import { verifyPassword } from './passwordHasher.js';

export interface AccountDeletionAccount {
  _id: Types.ObjectId;
  registrationMethod: RegistrationMethod;
  passwordHash?: string;
  googleSubject?: string;
}

export interface AccountDeletionOperations {
  findAccount: (userId: Types.ObjectId) => Promise<AccountDeletionAccount | null>;
  findAcceptedMembership: (
    userId: Types.ObjectId
  ) => Promise<{ householdId: Types.ObjectId } | null>;
  findOwnedHousehold: (
    userId: Types.ObjectId
  ) => Promise<{ _id: Types.ObjectId } | null>;
  hasOtherAcceptedMemberships: (
    householdId: Types.ObjectId,
    ownerUserId: Types.ObjectId
  ) => Promise<boolean>;
  deleteOwnedHousehold: (
    householdId: Types.ObjectId,
    ownerUserId: Types.ObjectId
  ) => Promise<void>;
  deleteAccountData: (userId: Types.ObjectId) => Promise<boolean>;
  saveDeletionFeedback: (
    feedback: AccountDeletionFeedback
  ) => Promise<void>;
}

export interface AccountDeletionDependencies {
  findAccount: (userId: string) => Promise<AccountDeletionAccount | null>;
  verifyPassword: (password: string, passwordHash: string) => Promise<boolean>;
  now: () => Date;
  withTransaction: <T>(
    operation: (operations: AccountDeletionOperations) => Promise<T>
  ) => Promise<T>;
}

export type RequestAccountDeletionResult =
  | { status: 'deleted' }
  | { status: 'already-deleted' }
  | { status: 'reauthentication-required' }
  | { status: 'google-reauthentication-required' }
  | { status: 'invalid-credentials' }
  | { status: 'coparent-account' }
  | { status: 'shared-household' }
  | { status: 'household-owner-required' };

export function createMongoOperations(
  session: ClientSession
): AccountDeletionOperations {
  return {
    findAccount: async (userId) =>
      UserModel.findById(userId)
        .select('+passwordHash +googleSubject')
        .session(session)
        .lean()
        .exec(),
    findAcceptedMembership: async (userId) =>
      HouseholdMembershipModel.findOne({
        userId,
        status: 'accepted'
      })
        .select('householdId')
        .session(session)
        .lean()
        .exec(),
    findOwnedHousehold: async (userId) =>
      HouseholdModel.findOne({ ownerUserId: userId })
        .select('_id')
        .session(session)
        .lean()
        .exec(),
    hasOtherAcceptedMemberships: async (householdId, ownerUserId) =>
      (await HouseholdMembershipModel.exists({
        householdId,
        status: 'accepted',
        userId: { $ne: ownerUserId }
      })
        .session(session)
        .exec()) !== null,
    deleteOwnedHousehold: async (householdId, ownerUserId) => {
      await FamilyMemberModel.deleteMany({ householdId }, { session }).exec();
      await HouseholdInvitationModel.deleteMany(
        { householdId },
        { session }
      ).exec();
      await HouseholdMembershipModel.deleteMany(
        { householdId },
        { session }
      ).exec();
      const deleted = await HouseholdModel.deleteOne(
        { _id: householdId, ownerUserId },
        { session }
      ).exec();
      if (deleted.deletedCount !== 1) {
        throw new Error('Owned household changed during account deletion.');
      }
    },
    deleteAccountData: async (userId) => {
      const deleted = await UserModel.deleteOne({ _id: userId }, { session }).exec();
      if (deleted.deletedCount !== 1) return false;

      await EmailVerificationTokenModel.deleteMany(
        { user: userId },
        { session }
      ).exec();
      await PasswordResetTokenModel.deleteMany(
        { user: userId },
        { session }
      ).exec();
      await GmailConnectionModel.deleteMany(
        { user: userId },
        { session }
      ).exec();
      await CalendarConnectionModel.deleteMany(
        { user: userId },
        { session }
      ).exec();
      await SummaryPreferencesModel.deleteMany(
        { user: userId },
        { session }
      ).exec();
      await HouseholdMembershipModel.deleteMany(
        { userId },
        { session }
      ).exec();
      await HouseholdInvitationModel.deleteMany(
        { invitedBy: userId },
        { session }
      ).exec();

      const serializedUserId = JSON.stringify(userId.toString());
      const userSessionPattern = new RegExp(
        `"userId"\\s*:\\s*${serializedUserId}(?=[,}])`
      );
      await mongoose.connection
        .collection('sessions')
        .deleteMany({ session: userSessionPattern }, { session });

      return true;
    },
    saveDeletionFeedback: async (feedback) => {
      await AccountDeletionFeedbackModel.create([feedback], { session });
    }
  };
}

const defaultDependencies: AccountDeletionDependencies = {
  findAccount: async (userId) => {
    if (!Types.ObjectId.isValid(userId)) return null;
    return UserModel.findById(new Types.ObjectId(userId))
      .select('+passwordHash +googleSubject')
      .lean()
      .exec();
  },
  verifyPassword,
  now: () => new Date(),
  withTransaction: (operation) =>
    mongoose.connection.transaction((session) =>
      operation(createMongoOperations(session))
    )
};

function isRecentAuthentication(
  userId: string,
  authentication: { userId: string; authenticatedAt: number } | undefined,
  now: Date
): boolean {
  if (
    !authentication ||
    authentication.userId !== userId ||
    !Number.isSafeInteger(authentication.authenticatedAt) ||
    !Number.isFinite(now.getTime())
  ) {
    return false;
  }
  const age = now.getTime() - authentication.authenticatedAt;
  return age >= 0 && age <= accountDeletionRecentAuthenticationWindowMs;
}

function authenticationChanged(
  current: AccountDeletionAccount,
  original: AccountDeletionAccount
): boolean {
  return (
    current.registrationMethod !== original.registrationMethod ||
    current.passwordHash !== original.passwordHash ||
    current.googleSubject !== original.googleSubject
  );
}

export async function requestAccountDeletion(
  userId: string,
  input: AccountDeletionRequestInput,
  googleAuthentication: { userId: string; authenticatedAt: number } | undefined,
  dependencies: AccountDeletionDependencies = defaultDependencies
): Promise<RequestAccountDeletionResult> {
  if (!Types.ObjectId.isValid(userId)) return { status: 'already-deleted' };
  const account = await dependencies.findAccount(userId);
  if (!account) return { status: 'already-deleted' };

  const now = dependencies.now();
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError('Account deletion time is invalid.');
  }
  if (
    account.registrationMethod === 'email_password' ||
    account.passwordHash !== undefined
  ) {
    if (!input.currentPassword || !account.passwordHash) {
      return { status: 'reauthentication-required' };
    }
    if (
      !(await dependencies.verifyPassword(
        input.currentPassword,
        account.passwordHash
      ))
    ) {
      return { status: 'invalid-credentials' };
    }
  } else if (!isRecentAuthentication(userId, googleAuthentication, now)) {
    return { status: 'google-reauthentication-required' };
  }

  const userObjectId = new Types.ObjectId(userId);
  return dependencies.withTransaction(async (operations) => {
    const currentAccount = await operations.findAccount(userObjectId);
    if (!currentAccount) return { status: 'already-deleted' };
    if (authenticationChanged(currentAccount, account)) {
      return { status: 'reauthentication-required' };
    }

    const acceptedMembership =
      await operations.findAcceptedMembership(userObjectId);
    if (acceptedMembership) return { status: 'coparent-account' };

    const household = await operations.findOwnedHousehold(userObjectId);
    if (input.scope === 'household' && !household) {
      return { status: 'household-owner-required' };
    }
    if (
      household &&
      (await operations.hasOtherAcceptedMemberships(
        household._id,
        userObjectId
      ))
    ) {
      return { status: 'shared-household' };
    }

    const deleted = await operations.deleteAccountData(userObjectId);
    if (!deleted) return { status: 'already-deleted' };
    if (household) {
      await operations.deleteOwnedHousehold(household._id, userObjectId);
    }
    await operations.saveDeletionFeedback({
      scope: input.scope,
      reason: input.reason,
      ...(input.explanation ? { explanation: input.explanation } : {}),
      submittedAt: now
    });
    return { status: 'deleted' };
  });
}
