import { Types, type UpdateQuery } from 'mongoose';
import {
  FamilyMemberModel,
  type FamilyMember
} from '../models/FamilyMember.js';
import type {
  CreateFamilyMemberInput,
  UpdateFamilyMemberInput
} from '../validation/familyMember.js';

export interface FamilyMemberRecord extends FamilyMember {
  _id: Types.ObjectId;
}

export interface FamilyMemberResponse {
  id: string;
  name: string;
  nickname?: string;
  relationship?: FamilyMember['relationship'];
  school?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface FamilyMemberDependencies {
  createForHousehold: (
    householdId: string,
    input: CreateFamilyMemberInput
  ) => Promise<FamilyMemberRecord>;
  listForHousehold: (householdId: string) => Promise<FamilyMemberRecord[]>;
  findInHousehold: (
    householdId: string,
    memberId: string
  ) => Promise<FamilyMemberRecord | null>;
  updateInHousehold: (
    householdId: string,
    memberId: string,
    input: UpdateFamilyMemberInput
  ) => Promise<FamilyMemberRecord | null>;
  deleteInHousehold: (
    householdId: string,
    memberId: string
  ) => Promise<boolean>;
}

const defaultDependencies: FamilyMemberDependencies = {
  createForHousehold: async (householdId, input) => {
    const member = await FamilyMemberModel.create({
      ...input,
      householdId: new Types.ObjectId(householdId)
    });
    return member.toObject();
  },
  listForHousehold: (householdId) =>
    FamilyMemberModel.find({
      householdId: new Types.ObjectId(householdId)
    })
      .sort({ createdAt: 1 })
      .lean()
      .exec(),
  findInHousehold: (householdId, memberId) =>
    FamilyMemberModel.findOne({
      _id: new Types.ObjectId(memberId),
      householdId: new Types.ObjectId(householdId)
    })
      .lean()
      .exec(),
  updateInHousehold: (householdId, memberId, input) => {
    const set: Partial<FamilyMember> = {};
    const unset: Record<string, 1> = {};

    if (input.name !== undefined) set.name = input.name;
    if (input.nickname === null) unset.nickname = 1;
    else if (input.nickname !== undefined) set.nickname = input.nickname;
    if (input.relationship === null) unset.relationship = 1;
    else if (input.relationship !== undefined) {
      set.relationship = input.relationship;
    }
    if (input.school === null) unset.school = 1;
    else if (input.school !== undefined) set.school = input.school;

    const update: UpdateQuery<FamilyMember> = {};
    if (Object.keys(set).length > 0) update.$set = set;
    if (Object.keys(unset).length > 0) update.$unset = unset;

    return FamilyMemberModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(memberId),
        householdId: new Types.ObjectId(householdId)
      },
      update,
      { new: true, runValidators: true }
    )
      .lean()
      .exec();
  },
  deleteInHousehold: async (householdId, memberId) => {
    const deleted = await FamilyMemberModel.findOneAndDelete({
      _id: new Types.ObjectId(memberId),
      householdId: new Types.ObjectId(householdId)
    }).exec();
    return deleted !== null;
  }
};

function toResponse(record: FamilyMemberRecord): FamilyMemberResponse {
  return {
    id: record._id.toString(),
    name: record.name,
    nickname: record.nickname,
    relationship: record.relationship,
    school: record.school,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export async function createFamilyMember(
  householdId: string,
  input: CreateFamilyMemberInput,
  dependencies: FamilyMemberDependencies = defaultDependencies
): Promise<FamilyMemberResponse> {
  const member = await dependencies.createForHousehold(householdId, input);
  return toResponse(member);
}

export async function listFamilyMembers(
  householdId: string,
  dependencies: FamilyMemberDependencies = defaultDependencies
): Promise<FamilyMemberResponse[]> {
  const members = await dependencies.listForHousehold(householdId);
  return members.map(toResponse);
}

export async function getFamilyMember(
  householdId: string,
  memberId: string,
  dependencies: FamilyMemberDependencies = defaultDependencies
): Promise<FamilyMemberResponse | null> {
  const member = await dependencies.findInHousehold(householdId, memberId);
  return member ? toResponse(member) : null;
}

export async function updateFamilyMember(
  householdId: string,
  memberId: string,
  input: UpdateFamilyMemberInput,
  dependencies: FamilyMemberDependencies = defaultDependencies
): Promise<FamilyMemberResponse | null> {
  const member = await dependencies.updateInHousehold(
    householdId,
    memberId,
    input
  );
  return member ? toResponse(member) : null;
}

export async function deleteFamilyMember(
  householdId: string,
  memberId: string,
  dependencies: FamilyMemberDependencies = defaultDependencies
): Promise<boolean> {
  return dependencies.deleteInHousehold(householdId, memberId);
}
