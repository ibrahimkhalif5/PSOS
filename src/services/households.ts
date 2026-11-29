import { Types } from 'mongoose';
import {
  HouseholdModel,
  type Household
} from '../models/Household.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import type { CreateHouseholdInput } from '../validation/createHousehold.js';

export interface HouseholdRecord extends Household {
  _id: Types.ObjectId;
}

export interface HouseholdResponse {
  id: string;
  name?: string;
  cityProvince?: string;
  postalCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface HouseholdDependencies {
  findByOwnerId: (ownerUserId: string) => Promise<HouseholdRecord | null>;
  hasAcceptedMembership: (userId: string) => Promise<boolean>;
  createForOwner: (
    ownerUserId: string,
    input: CreateHouseholdInput
  ) => Promise<HouseholdRecord>;
}

export type CreateHouseholdResult =
  | { status: 'created'; household: HouseholdResponse }
  | { status: 'already-exists' };

const defaultDependencies: HouseholdDependencies = {
  findByOwnerId: (ownerUserId) =>
    HouseholdModel.findOne({
      ownerUserId: new Types.ObjectId(ownerUserId)
    })
      .lean()
      .exec(),
  hasAcceptedMembership: async (userId) =>
    (await HouseholdMembershipModel.exists({
      userId: new Types.ObjectId(userId),
      status: 'accepted'
    }).exec()) !== null,
  createForOwner: async (ownerUserId, input) => {
    const household = await HouseholdModel.create({
      ...input,
      ownerUserId: new Types.ObjectId(ownerUserId)
    });
    return household.toObject();
  }
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}

export function toHouseholdResponse(record: HouseholdRecord): HouseholdResponse {
  return {
    id: record._id.toString(),
    name: record.name,
    cityProvince: record.cityProvince,
    postalCode: record.postalCode,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export async function createHousehold(
  ownerUserId: string,
  input: CreateHouseholdInput,
  dependencies: HouseholdDependencies = defaultDependencies
): Promise<CreateHouseholdResult> {
  try {
    if (await dependencies.findByOwnerId(ownerUserId)) {
      return { status: 'already-exists' };
    }
    if (await dependencies.hasAcceptedMembership(ownerUserId)) {
      return { status: 'already-exists' };
    }

    const household = await dependencies.createForOwner(ownerUserId, input);
    return { status: 'created', household: toHouseholdResponse(household) };
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) return { status: 'already-exists' };
    throw error;
  }
}

export async function getHouseholdForOwner(
  ownerUserId: string,
  dependencies: HouseholdDependencies = defaultDependencies
): Promise<HouseholdResponse | null> {
  const household = await dependencies.findByOwnerId(ownerUserId);
  return household ? toHouseholdResponse(household) : null;
}

export async function getHouseholdById(
  householdId: string
): Promise<HouseholdResponse | null> {
  if (!Types.ObjectId.isValid(householdId)) return null;
  const household = await HouseholdModel.findById(
    new Types.ObjectId(householdId)
  )
    .lean()
    .exec();
  return household ? toHouseholdResponse(household) : null;
}
