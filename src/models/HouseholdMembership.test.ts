import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  HouseholdMembershipModel,
  householdMembershipSchema
} from './HouseholdMembership.js';

describe('HouseholdMembership model', () => {
  it('validates accepted membership references and timestamps', async () => {
    const membership = new HouseholdMembershipModel({
      householdId: new Types.ObjectId(),
      userId: new Types.ObjectId(),
      invitationId: new Types.ObjectId(),
      invitedBy: new Types.ObjectId(),
      invitedAt: new Date(),
      acceptedAt: new Date()
    });

    await expect(membership.validate()).resolves.toBeUndefined();
    expect(membership.status).toBe('accepted');
    expect(membership.removedAt).toBeNull();
  });

  it('allows only one accepted co-parent per household and one active household per user', () => {
    const indexes = householdMembershipSchema.indexes();
    const activeHouseholdIndex = indexes.find(
      ([fields]) => fields.householdId === 1 && fields.userId === undefined
    );
    const activeUserIndex = indexes.find(
      ([fields]) => fields.userId === 1 && fields.householdId === undefined
    );

    expect(activeHouseholdIndex?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { status: 'accepted' }
    });
    expect(activeUserIndex?.[1]).toMatchObject({
      unique: true,
      partialFilterExpression: { status: 'accepted' }
    });
  });
});
