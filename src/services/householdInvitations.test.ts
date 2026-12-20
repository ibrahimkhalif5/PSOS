import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  acceptHouseholdInvitation,
  cancelHouseholdInvitation,
  createHouseholdInvitation,
  createHouseholdInvitationForDevelopment,
  HOUSEHOLD_INVITATION_LIFETIME_MS,
  removeHouseholdCoParent,
  type HouseholdCoParentRemovalDependencies,
  type HouseholdInvitationDependencies,
  type InvitationAcceptanceOperations
} from './householdInvitations.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

const ownerId = '65f1a4b2c3d4e5f678901234';
const invitedUserId = '65f1a4b2c3d4e5f678901235';
const householdId = '65f1a4b2c3d4e5f678901236';
const invitationId = new Types.ObjectId('65f1a4b2c3d4e5f678901237');
const rawToken = Buffer.alloc(32, 3).toString('base64url');
const tokenHash = createHash('sha256').update(rawToken).digest('hex');
const now = new Date('2026-11-26T20:00:00.000Z');
const invitation = {
  id: invitationId,
  householdId: new Types.ObjectId(householdId),
  invitedBy: new Types.ObjectId(ownerId),
  invitedEmail: 'alex@example.test'
};

function makeOperations(
  overrides: Partial<InvitationAcceptanceOperations> = {}
) {
  const operations: InvitationAcceptanceOperations = {
    findInvitation: vi.fn(async () => invitation),
    findAccount: vi.fn(async () => ({
      email: 'alex@example.test',
      emailVerifiedAt: new Date('2026-11-25T00:00:00.000Z')
    })),
    userOwnsHousehold: vi.fn(async () => false),
    userHasAcceptedMembership: vi.fn(async () => false),
    householdHasAcceptedMembership: vi.fn(async () => false),
    consumeInvitation: vi.fn(async () => true),
    saveMembership: vi.fn(async () => undefined),
    ...overrides
  };
  return operations;
}

function makeDependencies(
  overrides: Partial<HouseholdInvitationDependencies> = {},
  operationOverrides: Partial<InvitationAcceptanceOperations> = {}
) {
  const operations = makeOperations(operationOverrides);
  const dependencies: HouseholdInvitationDependencies = {
    now: () => now,
    generateToken: () => rawToken,
    findAccountById: vi.fn(async () => ({
      id: ownerId,
      email: 'maya@example.test'
    })),
    findAccountByEmail: vi.fn(async () => null),
    userHasHousehold: vi.fn(async () => false),
    expirePendingInvitations: vi.fn(async () => undefined),
    expireInvitationToken: vi.fn(async () => undefined),
    hasAcceptedMembershipForHousehold: vi.fn(async () => false),
    createInvitation: vi.fn(async (
      input: Parameters<HouseholdInvitationDependencies['createInvitation']>[0]
    ) => ({
      id: invitationId.toString(),
      householdId: input.householdId,
      invitedBy: input.invitedBy,
      invitedEmail: input.invitedEmail,
      tokenHash: input.tokenHash,
      status: 'pending' as const,
      expiresAt: input.expiresAt,
      createdAt: input.now
    })),
    cancelUndeliveredInvitation: vi.fn(async () => undefined),
    sendEmail: vi.fn(async () => undefined),
    withTransaction: vi.fn(async (operation) => operation(operations)),
    ...overrides
  };
  return { dependencies, operations };
}

describe('household invitation creation', () => {
  it('creates a seven-day invitation while persisting only a token hash', async () => {
    const mocks = makeDependencies();

    const result = await createHouseholdInvitation(
      ownerId,
      householdId,
      ' Alex@Example.Test ',
      'Chen Household',
      mocks.dependencies
    );

    expect(result).toMatchObject({
      status: 'created',
      invitation: {
        id: invitationId.toString(),
        email: 'alex@example.test',
        status: 'pending',
        expiresAt: new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS)
      }
    });
    expect(mocks.dependencies.createInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        invitedEmail: 'alex@example.test',
        tokenHash,
        expiresAt: new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS)
      })
    );
    expect(mocks.dependencies.sendEmail).toHaveBeenCalledWith(
      'alex@example.test',
      rawToken,
      'Chen Household',
      new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS)
    );
    expect(JSON.stringify(result)).not.toContain(rawToken);
    expect(JSON.stringify(result)).not.toContain(tokenHash);
  });

  it('creates a development invitation through the normal service without sending email', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    const mocks = makeDependencies();

    const result = await createHouseholdInvitationForDevelopment(
      ownerId,
      householdId,
      'alex@example.test',
      'Chen Household',
      mocks.dependencies
    );

    expect(result).toMatchObject({
      status: 'created',
      token: rawToken,
      invitation: {
        email: 'alex@example.test',
        status: 'pending',
        expiresAt: new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS)
      }
    });
    expect(mocks.dependencies.createInvitation).toHaveBeenCalledWith(
      expect.objectContaining({ tokenHash, expiresAt: new Date(now.getTime() + HOUSEHOLD_INVITATION_LIFETIME_MS) })
    );
    expect(mocks.dependencies.sendEmail).not.toHaveBeenCalled();
  });

  it('restricts raw-token issuance to development and returns no token for ineligible invitations', async () => {
    const production = makeDependencies();
    vi.stubEnv('NODE_ENV', 'production');
    await expect(
      createHouseholdInvitationForDevelopment(
        ownerId,
        householdId,
        'alex@example.test',
        undefined,
        production.dependencies
      )
    ).rejects.toThrow('only in development');
    expect(production.dependencies.findAccountById).not.toHaveBeenCalled();

    vi.stubEnv('NODE_ENV', 'development');
    const conflict = makeDependencies({
      hasAcceptedMembershipForHousehold: vi.fn(async () => true)
    });
    const result = await createHouseholdInvitationForDevelopment(
      ownerId,
      householdId,
      'alex@example.test',
      undefined,
      conflict.dependencies
    );
    expect(result).toEqual({ status: 'conflict' });
    expect('token' in result).toBe(false);
    expect(conflict.dependencies.sendEmail).not.toHaveBeenCalled();
  });

  it.each([
    ['same email', 'maya@example.test', 'maya@example.test'],
    ['different capitalization', 'MAYA@EXAMPLE.TEST', 'maya@example.test'],
    ['surrounding whitespace', '  Maya@Example.Test  ', ' MAYA@example.test ']
  ])('rejects self-invitations with %s before creating or emailing them', async (_label, enteredEmail, ownerEmail) => {
    const selfInvite = makeDependencies({
      findAccountById: vi.fn(async () => ({
        id: ownerId,
        email: ownerEmail
      }))
    });

    await expect(
      createHouseholdInvitation(
        ownerId,
        householdId,
        enteredEmail,
        undefined,
        selfInvite.dependencies
      )
    ).resolves.toEqual({ status: 'self-invitation' });
    expect(selfInvite.dependencies.expirePendingInvitations).not.toHaveBeenCalled();
    expect(selfInvite.dependencies.createInvitation).not.toHaveBeenCalled();
    expect(selfInvite.dependencies.sendEmail).not.toHaveBeenCalled();
  });

  it('rejects existing household conflicts and duplicate active membership', async () => {
    const conflictingAccount = makeDependencies({
      findAccountByEmail: vi.fn(async () => ({
        id: invitedUserId,
        email: 'alex@example.test'
      })),
      userHasHousehold: vi.fn(async () => true)
    });
    await expect(
      createHouseholdInvitation(
        ownerId,
        householdId,
        'alex@example.test',
        undefined,
        conflictingAccount.dependencies
      )
    ).resolves.toEqual({ status: 'conflict' });

    const acceptedMembership = makeDependencies({
      hasAcceptedMembershipForHousehold: vi.fn(async () => true)
    });
    await expect(
      createHouseholdInvitation(
        ownerId,
        householdId,
        'alex@example.test',
        undefined,
        acceptedMembership.dependencies
      )
    ).resolves.toEqual({ status: 'conflict' });
  });

  it('releases the invitation slot when delivery fails', async () => {
    const mocks = makeDependencies({
      sendEmail: vi.fn(async () => {
        throw new Error('provider response must not be exposed');
      })
    });

    await expect(
      createHouseholdInvitation(
        ownerId,
        householdId,
        'alex@example.test',
        undefined,
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'email-failed' });
    expect(mocks.dependencies.cancelUndeliveredInvitation).toHaveBeenCalledWith(
      invitationId.toString(),
      now
    );
  });

  it('maps a concurrent active-invitation index conflict to a conflict result', async () => {
    const mocks = makeDependencies({
      createInvitation: vi.fn(async () => {
        throw Object.assign(new Error('duplicate active invitation'), {
          code: 11000
        });
      })
    });

    await expect(
      createHouseholdInvitation(
        ownerId,
        householdId,
        'alex@example.test',
        undefined,
        mocks.dependencies
      )
    ).resolves.toEqual({ status: 'conflict' });
    expect(mocks.dependencies.sendEmail).not.toHaveBeenCalled();
  });
});

describe('household invitation acceptance', () => {
  it.each([
    ['existing verified account', invitedUserId],
    ['newly registered verified account', '65f1a4b2c3d4e5f678901238']
  ])('accepts for a %s with the invited verified email', async (_label, userId) => {
    const mocks = makeDependencies();

    await expect(
      acceptHouseholdInvitation(userId, rawToken, mocks.dependencies)
    ).resolves.toEqual({ status: 'accepted' });
    expect(mocks.dependencies.expireInvitationToken).toHaveBeenCalledWith(
      tokenHash,
      now
    );
    expect(mocks.operations.consumeInvitation).toHaveBeenCalledWith(
      invitationId,
      new Types.ObjectId(userId),
      now
    );
    expect(mocks.operations.saveMembership).toHaveBeenCalledWith(
      invitation,
      new Types.ObjectId(userId),
      now
    );
  });

  describe('household co-parent removal', () => {
    it('marks the active membership removed and closes its accepted invitation atomically', async () => {
      const operations = {
        removeActiveMembership: vi.fn(async () => ({
          invitationId
        })),
        closeAcceptedInvitation: vi.fn(async () => undefined)
      };
      const dependencies: HouseholdCoParentRemovalDependencies = {
        withTransaction: vi.fn(async (operation) => operation(operations))
      };

      await expect(
        removeHouseholdCoParent(householdId, now, dependencies)
      ).resolves.toBe(true);
      expect(operations.removeActiveMembership).toHaveBeenCalledWith(
        new Types.ObjectId(householdId),
        now
      );
      expect(operations.closeAcceptedInvitation).toHaveBeenCalledWith(
        new Types.ObjectId(householdId),
        invitationId
      );
    });

    describe('household invitation cancellation', () => {
      it('cancels a pending invitation, and distinguishes missing from closed records', async () => {
        const base = {
          expirePending: vi.fn(async () => undefined),
          cancelPending: vi.fn(async () => true),
          existsForHousehold: vi.fn(async () => true)
        };

        await expect(
          cancelHouseholdInvitation(
            householdId,
            invitationId.toString(),
            now,
            base
          )
        ).resolves.toEqual({ status: 'cancelled' });

        base.cancelPending.mockResolvedValue(false);
        await expect(
          cancelHouseholdInvitation(
            householdId,
            invitationId.toString(),
            now,
            base
          )
        ).resolves.toEqual({ status: 'not-pending' });

        base.existsForHousehold.mockResolvedValue(false);
        await expect(
          cancelHouseholdInvitation(
            householdId,
            invitationId.toString(),
            now,
            base
          )
        ).resolves.toEqual({ status: 'not-found' });
      });
    });

    it('does not close an invitation when no accepted co-parent exists', async () => {
      const operations = {
        removeActiveMembership: vi.fn(async () => null),
        closeAcceptedInvitation: vi.fn(async () => undefined)
      };
      const dependencies: HouseholdCoParentRemovalDependencies = {
        withTransaction: async (operation) => operation(operations)
      };

      await expect(
        removeHouseholdCoParent(householdId, now, dependencies)
      ).resolves.toBe(false);
      expect(operations.closeAcceptedInvitation).not.toHaveBeenCalled();
    });
  });

  it('rejects invalid, expired, reused, unverified, and wrong-email invitations', async () => {
    const invalidFormat = makeDependencies();
    await expect(
      acceptHouseholdInvitation(invitedUserId, 'invalid', invalidFormat.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(invalidFormat.dependencies.withTransaction).not.toHaveBeenCalled();

    const expiredOrReused = makeDependencies(
      {},
      { findInvitation: vi.fn(async () => null) }
    );
    await expect(
      acceptHouseholdInvitation(
        invitedUserId,
        rawToken,
        expiredOrReused.dependencies
      )
    ).resolves.toEqual({ status: 'invalid-token' });

    const unverified = makeDependencies(
      {},
      {
        findAccount: vi.fn(async () => ({
          email: 'alex@example.test',
          emailVerifiedAt: null
        }))
      }
    );
    await expect(
      acceptHouseholdInvitation(invitedUserId, rawToken, unverified.dependencies)
    ).resolves.toEqual({ status: 'email-not-verified' });

    const wrongEmail = makeDependencies(
      {},
      {
        findAccount: vi.fn(async () => ({
          email: 'other@example.test',
          emailVerifiedAt: now
        }))
      }
    );
    await expect(
      acceptHouseholdInvitation(invitedUserId, rawToken, wrongEmail.dependencies)
    ).resolves.toEqual({ status: 'email-mismatch' });
  });

  it('rejects a user who owns or already belongs to another household', async () => {
    const ownerConflict = makeDependencies(
      {},
      { userOwnsHousehold: vi.fn(async () => true) }
    );
    await expect(
      acceptHouseholdInvitation(invitedUserId, rawToken, ownerConflict.dependencies)
    ).resolves.toEqual({ status: 'membership-conflict' });

    const membershipConflict = makeDependencies(
      {},
      { userHasAcceptedMembership: vi.fn(async () => true) }
    );
    await expect(
      acceptHouseholdInvitation(
        invitedUserId,
        rawToken,
        membershipConflict.dependencies
      )
    ).resolves.toEqual({ status: 'membership-conflict' });

    const householdConflict = makeDependencies(
      {},
      { householdHasAcceptedMembership: vi.fn(async () => true) }
    );
    await expect(
      acceptHouseholdInvitation(
        invitedUserId,
        rawToken,
        householdConflict.dependencies
      )
    ).resolves.toEqual({ status: 'membership-conflict' });
  });

  it('does not save a membership if the one-time invitation was consumed concurrently', async () => {
    const mocks = makeDependencies(
      {},
      { consumeInvitation: vi.fn(async () => false) }
    );

    await expect(
      acceptHouseholdInvitation(invitedUserId, rawToken, mocks.dependencies)
    ).resolves.toEqual({ status: 'invalid-token' });
    expect(mocks.operations.saveMembership).not.toHaveBeenCalled();
  });
});
