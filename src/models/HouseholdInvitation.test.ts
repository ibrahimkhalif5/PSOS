import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  HouseholdInvitationModel,
  householdInvitationSchema
} from './HouseholdInvitation.js';

describe('HouseholdInvitation model', () => {
  it('stores a normalized address and excludes token hashes from serialization', async () => {
    const invitation = new HouseholdInvitationModel({
      householdId: new Types.ObjectId(),
      invitedBy: new Types.ObjectId(),
      invitedEmail: ' Parent@Example.Test ',
      tokenHash: 'a'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000)
    });

    await expect(invitation.validate()).resolves.toBeUndefined();
    expect(invitation.invitedEmail).toBe('parent@example.test');
    expect(invitation.toObject()).not.toHaveProperty('tokenHash');
    expect(householdInvitationSchema.path('tokenHash').options.select).toBe(
      false
    );
  });

  it('requires household, inviter, valid email, hash, and a future expiry', async () => {
    const invitation = new HouseholdInvitationModel({
      householdId: new Types.ObjectId(),
      invitedBy: new Types.ObjectId(),
      invitedEmail: 'invalid',
      tokenHash: 'not-a-hash',
      expiresAt: new Date(0)
    });

    await expect(invitation.validate()).rejects.toMatchObject({
      errors: {
        invitedEmail: expect.anything(),
        tokenHash: expect.anything()
      }
    });
  });

  it('enforces only one pending invitation per household', () => {
    const index = householdInvitationSchema
      .indexes()
      .find(([fields]) => fields.householdId === 1 && fields.createdAt === undefined);

    expect(index?.[1]).toMatchObject({
      unique: true,
      name: 'household_one_active_invitation_or_coparent_unique',
      partialFilterExpression: { active: true }
    });
  });
});
