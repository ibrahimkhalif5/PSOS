import { createHash, randomBytes } from 'node:crypto';
import mongoose, { Types, type ClientSession } from 'mongoose';
import { HouseholdInvitationModel } from '../models/HouseholdInvitation.js';
import type { HouseholdInvitationStatus } from '../models/HouseholdInvitation.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import { HouseholdModel } from '../models/Household.js';
import { UserModel } from '../models/User.js';
import { isValidVerificationTokenFormat } from '../validation/verifyEmail.js';
import { sendHouseholdInvitationEmail } from './householdInvitationEmail.js';

export const HOUSEHOLD_INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1_000;

export interface HouseholdInvitationSummary {
  id: string;
  email: string;
  status: HouseholdInvitationStatus;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt?: Date;
}

export interface HouseholdMemberStatus {
  status: 'accepted' | 'removed';
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName?: string;
  } | null;
  acceptedAt: Date;
  removedAt: Date | null;
}

export interface HouseholdInvitationStatusResponse {
  invitations: HouseholdInvitationSummary[];
  coParent: HouseholdMemberStatus | null;
}

interface InvitationRecord {
  id: string;
  householdId: string;
  invitedBy: string;
  invitedEmail: string;
  tokenHash: string;
  status: HouseholdInvitationStatus;
  expiresAt: Date;
  acceptedAt?: Date;
  createdAt: Date;
}

interface InvitationCreationInput {
  householdId: string;
  invitedBy: string;
  invitedEmail: string;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

interface AcceptanceInvitation {
  id: Types.ObjectId;
  householdId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  invitedEmail: string;
}

interface VerifiedAccount {
  email: string;
  emailVerifiedAt: Date | null;
}

export interface InvitationAcceptanceOperations {
  findInvitation: (
    tokenHash: string,
    now: Date
  ) => Promise<AcceptanceInvitation | null>;
  findAccount: (userId: Types.ObjectId) => Promise<VerifiedAccount | null>;
  userOwnsHousehold: (userId: Types.ObjectId) => Promise<boolean>;
  userHasAcceptedMembership: (userId: Types.ObjectId) => Promise<boolean>;
  householdHasAcceptedMembership: (
    householdId: Types.ObjectId
  ) => Promise<boolean>;
  consumeInvitation: (
    invitationId: Types.ObjectId,
    userId: Types.ObjectId,
    now: Date
  ) => Promise<boolean>;
  saveMembership: (
    invitation: AcceptanceInvitation,
    userId: Types.ObjectId,
    now: Date
  ) => Promise<void>;
}

export interface HouseholdInvitationDependencies {
  now: () => Date;
  generateToken: () => string;
  findAccountById: (
    userId: string
  ) => Promise<{ id: string; email: string } | null>;
  findAccountByEmail: (
    email: string
  ) => Promise<{ id: string; email: string } | null>;
  userHasHousehold: (userId: string) => Promise<boolean>;
  expirePendingInvitations: (householdId: string, now: Date) => Promise<void>;
  expireInvitationToken: (tokenHash: string, now: Date) => Promise<void>;
  hasAcceptedMembershipForHousehold: (householdId: string) => Promise<boolean>;
  createInvitation: (
    input: InvitationCreationInput
  ) => Promise<InvitationRecord>;
  cancelUndeliveredInvitation: (
    invitationId: string,
    now: Date
  ) => Promise<void>;
  sendEmail: (
    email: string,
    token: string,
    householdName: string | undefined,
    expiresAt: Date
  ) => Promise<void>;
  withTransaction: <T>(
    operation: (operations: InvitationAcceptanceOperations) => Promise<T>
  ) => Promise<T>;
}

export interface HouseholdCoParentRemovalOperations {
  removeActiveMembership: (
    householdId: Types.ObjectId,
    now: Date
  ) => Promise<{ invitationId: Types.ObjectId } | null>;
  closeAcceptedInvitation: (
    householdId: Types.ObjectId,
    invitationId: Types.ObjectId
  ) => Promise<void>;
}

export interface HouseholdCoParentRemovalDependencies {
  withTransaction: <T>(
    operation: (operations: HouseholdCoParentRemovalOperations) => Promise<T>
  ) => Promise<T>;
}

export interface HouseholdInvitationCancellationDependencies {
  expirePending: (householdId: string, now: Date) => Promise<void>;
  cancelPending: (
    householdId: string,
    invitationId: string,
    now: Date
  ) => Promise<boolean>;
  existsForHousehold: (
    householdId: string,
    invitationId: string
  ) => Promise<boolean>;
}

export type CreateInvitationResult =
  | { status: 'created'; invitation: HouseholdInvitationSummary }
  | { status: 'conflict' }
  | { status: 'self-invitation' }
  | { status: 'email-failed' };

export type AcceptInvitationResult =
  | { status: 'accepted' }
  | { status: 'invalid-token' }
  | { status: 'email-not-verified' }
  | { status: 'email-mismatch' }
  | { status: 'membership-conflict' };

export type CancelInvitationResult =
  | { status: 'cancelled' }
  | { status: 'not-found' }
  | { status: 'not-pending' };

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}

function toInvitationSummary(record: {
  _id: Types.ObjectId;
  invitedEmail: string;
  status: HouseholdInvitationStatus;
  createdAt: Date;
  expiresAt: Date;
  acceptedAt?: Date;
}): HouseholdInvitationSummary {
  return {
    id: record._id.toString(),
    email: record.invitedEmail,
    status: record.status,
    createdAt: record.createdAt,
    expiresAt: record.expiresAt,
    acceptedAt: record.acceptedAt
  };
}

function toInvitationRecord(record: {
  _id: Types.ObjectId;
  householdId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  invitedEmail: string;
  tokenHash: string;
  status: HouseholdInvitationStatus;
  expiresAt: Date;
  acceptedAt?: Date;
  createdAt: Date;
}): InvitationRecord {
  return {
    id: record._id.toString(),
    householdId: record.householdId.toString(),
    invitedBy: record.invitedBy.toString(),
    invitedEmail: record.invitedEmail,
    tokenHash: record.tokenHash,
    status: record.status,
    expiresAt: record.expiresAt,
    acceptedAt: record.acceptedAt,
    createdAt: record.createdAt
  };
}

function createAcceptanceOperations(
  session: ClientSession
): InvitationAcceptanceOperations {
  return {
    findInvitation: async (tokenHash, now) => {
      const invitation = await HouseholdInvitationModel.findOne({
        tokenHash,
        status: 'pending',
        active: true,
        expiresAt: { $gt: now }
      })
        .select('+tokenHash +active householdId invitedBy invitedEmail')
        .session(session)
        .lean()
        .exec();
      return invitation
        ? {
            id: invitation._id,
            householdId: invitation.householdId,
            invitedBy: invitation.invitedBy,
            invitedEmail: invitation.invitedEmail
          }
        : null;
    },
    findAccount: async (userId) =>
      UserModel.findById(userId)
        .select('email emailVerifiedAt')
        .session(session)
        .lean()
        .exec(),
    userOwnsHousehold: async (userId) =>
      (await HouseholdModel.exists({ ownerUserId: userId })
        .session(session)
        .exec()) !== null,
    userHasAcceptedMembership: async (userId) =>
      (await HouseholdMembershipModel.exists({
        userId,
        status: 'accepted'
      })
        .session(session)
        .exec()) !== null,
    householdHasAcceptedMembership: async (householdId) =>
      (await HouseholdMembershipModel.exists({
        householdId,
        status: 'accepted'
      })
        .session(session)
        .exec()) !== null,
    consumeInvitation: async (invitationId, userId, now) =>
      (await HouseholdInvitationModel.findOneAndUpdate(
        {
          _id: invitationId,
          status: 'pending',
          active: true,
          expiresAt: { $gt: now }
        },
        {
          $set: {
            status: 'accepted',
            acceptedBy: userId,
            acceptedAt: now
          }
        },
        { new: true, session }
      )
        .select('_id')
        .lean()
        .exec()) !== null,
    saveMembership: async (invitation, userId, now) => {
      await HouseholdMembershipModel.findOneAndUpdate(
        {
          householdId: invitation.householdId,
          userId
        },
        {
          $set: {
            invitationId: invitation.id,
            status: 'accepted',
            invitedAt: now,
            acceptedAt: now,
            removedAt: null
          },
          $setOnInsert: {
            householdId: invitation.householdId,
            userId,
            invitedBy: invitation.invitedBy
          }
        },
        {
          new: true,
          upsert: true,
          runValidators: true,
          setDefaultsOnInsert: true,
          session
        }
      ).exec();
    }
  };
}

const defaultDependencies: HouseholdInvitationDependencies = {
  now: () => new Date(),
  generateToken: () => randomBytes(32).toString('base64url'),
  findAccountById: async (userId) => {
    const user = await UserModel.findById(new Types.ObjectId(userId))
      .select('email')
      .lean()
      .exec();
    return user ? { id: user._id.toString(), email: user.email } : null;
  },
  findAccountByEmail: async (email) => {
    const user = await UserModel.findOne({ email })
      .select('email')
      .lean()
      .exec();
    return user ? { id: user._id.toString(), email: user.email } : null;
  },
  userHasHousehold: async (userId) => {
    const objectId = new Types.ObjectId(userId);
    const owned = await HouseholdModel.exists({
      ownerUserId: objectId
    }).exec();
    if (owned) return true;
    return (
      (await HouseholdMembershipModel.exists({
        userId: objectId,
        status: 'accepted'
      }).exec()) !== null
    );
  },
  expirePendingInvitations: async (householdId, now) => {
    await HouseholdInvitationModel.updateMany(
      {
        householdId: new Types.ObjectId(householdId),
        status: 'pending',
        active: true,
        expiresAt: { $lte: now }
      },
      { $set: { status: 'expired', active: false } }
    ).exec();
  },
  expireInvitationToken: async (tokenHash, now) => {
    await HouseholdInvitationModel.updateOne(
      {
        tokenHash,
        status: 'pending',
        active: true,
        expiresAt: { $lte: now }
      },
      { $set: { status: 'expired', active: false } }
    ).exec();
  },
  hasAcceptedMembershipForHousehold: async (householdId) =>
    (await HouseholdMembershipModel.exists({
      householdId: new Types.ObjectId(householdId),
      status: 'accepted'
    }).exec()) !== null,
  createInvitation: async (input) => {
    const invitation = await HouseholdInvitationModel.create({
      householdId: new Types.ObjectId(input.householdId),
      invitedBy: new Types.ObjectId(input.invitedBy),
      invitedEmail: input.invitedEmail,
      tokenHash: input.tokenHash,
      active: true,
      status: 'pending',
      expiresAt: input.expiresAt,
      createdAt: input.now
    });
    return toInvitationRecord(invitation);
  },
  cancelUndeliveredInvitation: async (invitationId, now) => {
    await HouseholdInvitationModel.updateOne(
      {
        _id: new Types.ObjectId(invitationId),
        status: 'pending',
        active: true
      },
      { $set: { status: 'cancelled', active: false, cancelledAt: now } }
    ).exec();
  },
  sendEmail: sendHouseholdInvitationEmail,
  withTransaction: (operation) =>
    mongoose.connection.transaction((session) =>
      operation(createAcceptanceOperations(session))
    )
};

export async function createHouseholdInvitation(
  ownerUserId: string,
  householdId: string,
  email: string,
  householdName: string | undefined,
  dependencies: HouseholdInvitationDependencies = defaultDependencies
): Promise<CreateInvitationResult> {
  if (
    !Types.ObjectId.isValid(ownerUserId) ||
    !Types.ObjectId.isValid(householdId)
  ) {
    return { status: 'conflict' };
  }

  const now = dependencies.now();
  if (!Number.isFinite(now.getTime())) {
    throw new Error('Invitation clock returned an invalid date.');
  }
  const owner = await dependencies.findAccountById(ownerUserId);
  if (!owner) throw new Error('Invitation owner account was not found.');
  const invitedEmail = email.trim().toLowerCase();
  if (owner.email.trim().toLowerCase() === invitedEmail) {
    return { status: 'self-invitation' };
  }

  await dependencies.expirePendingInvitations(householdId, now);
  if (await dependencies.hasAcceptedMembershipForHousehold(householdId)) {
    return { status: 'conflict' };
  }

  const invitee = await dependencies.findAccountByEmail(invitedEmail);
  if (invitee && (await dependencies.userHasHousehold(invitee.id))) {
    return { status: 'conflict' };
  }

  const rawToken = dependencies.generateToken();
  if (!isValidVerificationTokenFormat(rawToken)) {
    throw new Error('Invitation token generator returned an invalid token.');
  }
  const expiresAt = new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS);
  const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');

  let invitation: InvitationRecord;
  try {
    invitation = await dependencies.createInvitation({
      householdId,
      invitedBy: ownerUserId,
      invitedEmail,
      tokenHash,
      expiresAt,
      now
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) return { status: 'conflict' };
    throw error;
  }

  try {
    await dependencies.sendEmail(
      invitedEmail,
      rawToken,
      householdName,
      expiresAt
    );
  } catch {
    await dependencies.cancelUndeliveredInvitation(invitation.id, now);
    return { status: 'email-failed' };
  }

  return {
    status: 'created',
    invitation: {
      id: invitation.id,
      email: invitation.invitedEmail,
      status: 'pending',
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt
    }
  };
}

export type DevelopmentHouseholdInvitationResult =
  | {
      status: 'created';
      invitation: HouseholdInvitationSummary;
      token: string;
    }
  | Exclude<CreateInvitationResult, { status: 'created' }>;

export async function createHouseholdInvitationForDevelopment(
  ownerUserId: string,
  householdId: string,
  email: string,
  householdName: string | undefined,
  overrides: Partial<HouseholdInvitationDependencies> = {}
): Promise<DevelopmentHouseholdInvitationResult> {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error(
      'Development invitation issuance is available only in development.'
    );
  }

  let rawToken: string | undefined;
  const result = await createHouseholdInvitation(
    ownerUserId,
    householdId,
    email,
    householdName,
    {
      ...defaultDependencies,
      ...overrides,
      sendEmail: async (_invitedEmail, token) => {
        rawToken = token;
      }
    }
  );

  if (result.status !== 'created') return result;
  if (!rawToken) {
    throw new Error('Development invitation token was not generated.');
  }

  return { ...result, token: rawToken };
}

export async function acceptHouseholdInvitation(
  userId: string,
  rawToken: string,
  dependencies: HouseholdInvitationDependencies = defaultDependencies
): Promise<AcceptInvitationResult> {
  if (!Types.ObjectId.isValid(userId) || !isValidVerificationTokenFormat(rawToken)) {
    return { status: 'invalid-token' };
  }

  const now = dependencies.now();
  if (!Number.isFinite(now.getTime())) {
    throw new Error('Invitation clock returned an invalid date.');
  }
  const userObjectId = new Types.ObjectId(userId);
  const tokenHash = createHash('sha256').update(rawToken, 'utf8').digest('hex');

  await dependencies.expireInvitationToken(tokenHash, now);

  try {
    return await dependencies.withTransaction(async (operations) => {
      const invitation = await operations.findInvitation(tokenHash, now);
      if (!invitation) return { status: 'invalid-token' };

      const account = await operations.findAccount(userObjectId);
      if (!account || !account.emailVerifiedAt) {
        return { status: 'email-not-verified' };
      }
      if (account.email.trim().toLowerCase() !== invitation.invitedEmail) {
        return { status: 'email-mismatch' };
      }
      if (invitation.invitedBy.equals(userObjectId)) {
        return { status: 'email-mismatch' };
      }

      if (
        (await operations.userOwnsHousehold(userObjectId)) ||
        (await operations.userHasAcceptedMembership(userObjectId)) ||
        (await operations.householdHasAcceptedMembership(
          invitation.householdId
        ))
      ) {
        return { status: 'membership-conflict' };
      }

      const consumed = await operations.consumeInvitation(
        invitation.id,
        userObjectId,
        now
      );
      if (!consumed) return { status: 'invalid-token' };

      await operations.saveMembership(invitation, userObjectId, now);
      return { status: 'accepted' };
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return { status: 'membership-conflict' };
    }
    throw error;
  }
}

export async function listHouseholdInvitationStatus(
  householdId: string,
  now = new Date()
): Promise<HouseholdInvitationStatusResponse> {
  const householdObjectId = new Types.ObjectId(householdId);
  await defaultDependencies.expirePendingInvitations(householdId, now);

  const invitations = await HouseholdInvitationModel.find({
    householdId: householdObjectId
  })
    .select('invitedEmail status createdAt expiresAt acceptedAt')
    .sort({ createdAt: -1 })
    .lean()
    .exec();

  const acceptedMembership = await HouseholdMembershipModel.findOne({
    householdId: householdObjectId,
    status: 'accepted'
  })
    .select('userId status acceptedAt removedAt')
    .lean()
    .exec();
  const membership =
    acceptedMembership ??
    (await HouseholdMembershipModel.findOne({
      householdId: householdObjectId,
      status: 'removed'
    })
      .select('userId status acceptedAt removedAt')
      .sort({ updatedAt: -1 })
      .lean()
      .exec());

  let coParent: HouseholdMemberStatus | null = null;
  if (membership) {
    const user = await UserModel.findById(membership.userId)
      .select('email firstName lastName')
      .lean()
      .exec();
    coParent = {
      status: membership.status,
      user: user
        ? {
            id: user._id.toString(),
            email: user.email,
            firstName: user.firstName,
            ...(user.lastName ? { lastName: user.lastName } : {})
          }
        : null,
      acceptedAt: membership.acceptedAt,
      removedAt: membership.removedAt
    };
  }

  return {
    invitations: invitations.map(toInvitationSummary),
    coParent
  };
}

export async function cancelHouseholdInvitation(
  householdId: string,
  invitationId: string,
  now = new Date(),
  dependencies: HouseholdInvitationCancellationDependencies =
    defaultCancellationDependencies
): Promise<CancelInvitationResult> {
  if (
    !Types.ObjectId.isValid(householdId) ||
    !Types.ObjectId.isValid(invitationId)
  ) {
    return { status: 'not-found' };
  }

  await dependencies.expirePending(householdId, now);
  if (await dependencies.cancelPending(householdId, invitationId, now)) {
    return { status: 'cancelled' };
  }

  const ownedInvitation = await dependencies.existsForHousehold(
    householdId,
    invitationId
  );
  return ownedInvitation ? { status: 'not-pending' } : { status: 'not-found' };
}

const defaultCancellationDependencies: HouseholdInvitationCancellationDependencies =
  {
    expirePending: (householdId, now) =>
      defaultDependencies.expirePendingInvitations(householdId, now),
    cancelPending: async (householdId, invitationId, now) => {
      const cancelled = await HouseholdInvitationModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(invitationId),
          householdId: new Types.ObjectId(householdId),
          status: 'pending',
          active: true,
          expiresAt: { $gt: now }
        },
        { $set: { status: 'cancelled', active: false, cancelledAt: now } },
        { new: true }
      )
        .select('_id')
        .lean()
        .exec();
      return cancelled !== null;
    },
    existsForHousehold: async (householdId, invitationId) =>
      (await HouseholdInvitationModel.exists({
        _id: new Types.ObjectId(invitationId),
        householdId: new Types.ObjectId(householdId)
      }).exec()) !== null
  };

export async function removeHouseholdCoParent(
  householdId: string,
  now = new Date(),
  dependencies: HouseholdCoParentRemovalDependencies = defaultRemovalDependencies
): Promise<boolean> {
  if (!Types.ObjectId.isValid(householdId)) return false;
  const householdObjectId = new Types.ObjectId(householdId);

  return dependencies.withTransaction(async (operations) => {
    const membership = await operations.removeActiveMembership(
      householdObjectId,
      now
    );
    if (!membership) return false;

    await operations.closeAcceptedInvitation(
      householdObjectId,
      membership.invitationId
    );
    return true;
  });
}

const defaultRemovalDependencies: HouseholdCoParentRemovalDependencies = {
  withTransaction: (operation) =>
    mongoose.connection.transaction(async (session) =>
      operation({
        removeActiveMembership: async (householdId, now) => {
          const membership = await HouseholdMembershipModel.findOneAndUpdate(
            { householdId, status: 'accepted' },
            { $set: { status: 'removed', removedAt: now } },
            { new: true, session }
          )
            .select('invitationId')
            .lean()
            .exec();
          return membership ? { invitationId: membership.invitationId } : null;
        },
        closeAcceptedInvitation: async (householdId, invitationId) => {
          await HouseholdInvitationModel.updateOne(
            {
              _id: invitationId,
              householdId,
              status: 'accepted',
              active: true
            },
            { $set: { status: 'closed', active: false } },
            { session }
          ).exec();
        }
      })
    )
};
