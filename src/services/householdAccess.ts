import { Types } from 'mongoose';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import type { HouseholdResponse } from './households.js';
import {
  getHouseholdById,
  getHouseholdForOwner
} from './households.js';

export type HouseholdAccessRole = 'owner' | 'coparent';

export interface HouseholdAccess {
  household: HouseholdResponse;
  role: HouseholdAccessRole;
}

export interface HouseholdAccessDependencies {
  findOwnedHousehold: (userId: string) => Promise<HouseholdResponse | null>;
  findAcceptedMembership: (
    userId: string
  ) => Promise<{ householdId: string } | null>;
  findHouseholdById: (householdId: string) => Promise<HouseholdResponse | null>;
}

const defaultDependencies: HouseholdAccessDependencies = {
  findOwnedHousehold: getHouseholdForOwner,
  findAcceptedMembership: async (userId) => {
    const membership = await HouseholdMembershipModel.findOne({
      userId: new Types.ObjectId(userId),
      status: 'accepted'
    })
      .select('householdId')
      .lean()
      .exec();
    return membership ? { householdId: membership.householdId.toString() } : null;
  },
  findHouseholdById: getHouseholdById
};

export async function resolveHouseholdAccess(
  userId: string,
  dependencies: HouseholdAccessDependencies = defaultDependencies
): Promise<HouseholdAccess | null> {
  if (!/^[a-f\d]{24}$/i.test(userId)) return null;

  const ownedHousehold = await dependencies.findOwnedHousehold(userId);
  if (ownedHousehold) return { household: ownedHousehold, role: 'owner' };

  const membership = await dependencies.findAcceptedMembership(userId);
  if (!membership) return null;
  const household = await dependencies.findHouseholdById(membership.householdId);
  return household ? { household, role: 'coparent' } : null;
}
