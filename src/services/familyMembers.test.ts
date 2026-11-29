import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type {
  FamilyMemberDependencies,
  FamilyMemberRecord
} from './familyMembers.js';
import {
  createFamilyMember,
  deleteFamilyMember,
  getFamilyMember,
  listFamilyMembers,
  updateFamilyMember
} from './familyMembers.js';

const householdId = '65f1a4b2c3d4e5f678901234';
const memberId = '65f1a4b2c3d4e5f678901235';
const record: FamilyMemberRecord = {
  _id: new Types.ObjectId(memberId),
  householdId: new Types.ObjectId(householdId),
  name: 'Ella',
  nickname: 'Ellie',
  relationship: 'child',
  school: 'Maple Grove School',
  createdAt: new Date('2026-11-25T12:00:00.000Z'),
  updatedAt: new Date('2026-11-25T12:00:00.000Z')
};

function makeDependencies(
  overrides: Partial<FamilyMemberDependencies> = {}
) {
  const createForHousehold = vi.fn(
    overrides.createForHousehold ?? (async () => record)
  );
  const listForHousehold = vi.fn(
    overrides.listForHousehold ?? (async () => [record])
  );
  const findInHousehold = vi.fn(
    overrides.findInHousehold ?? (async () => record)
  );
  const updateInHousehold = vi.fn(
    overrides.updateInHousehold ?? (async () => record)
  );
  const deleteInHousehold = vi.fn(
    overrides.deleteInHousehold ?? (async () => true)
  );
  const dependencies: FamilyMemberDependencies = {
    createForHousehold,
    listForHousehold,
    findInHousehold,
    updateInHousehold,
    deleteInHousehold
  };
  return {
    dependencies,
    createForHousehold,
    listForHousehold,
    findInHousehold,
    updateInHousehold,
    deleteInHousehold
  };
}

describe('family member service', () => {
  it('creates a member scoped to the resolved household', async () => {
    const mocks = makeDependencies();
    const input = {
      name: 'Ella',
      nickname: 'Ellie',
      relationship: 'child' as const
    };

    const result = await createFamilyMember(
      householdId,
      input,
      mocks.dependencies
    );

    expect(mocks.createForHousehold).toHaveBeenCalledWith(householdId, input);
    expect(result).toMatchObject({
      id: memberId,
      name: 'Ella',
      nickname: 'Ellie',
      relationship: 'child'
    });
    expect(result).not.toHaveProperty('householdId');
  });

  it('lists only records returned for the resolved household', async () => {
    const mocks = makeDependencies();

    const result = await listFamilyMembers(householdId, mocks.dependencies);

    expect(mocks.listForHousehold).toHaveBeenCalledWith(householdId);
    expect(result).toHaveLength(1);
    expect(result[0]).not.toHaveProperty('householdId');
  });

  it('retrieves a member using both household and member identifiers', async () => {
    const mocks = makeDependencies();

    await expect(
      getFamilyMember(householdId, memberId, mocks.dependencies)
    ).resolves.toMatchObject({ id: memberId, name: 'Ella' });
    expect(mocks.findInHousehold).toHaveBeenCalledWith(householdId, memberId);

    mocks.findInHousehold.mockResolvedValueOnce(null);
    await expect(
      getFamilyMember(householdId, memberId, mocks.dependencies)
    ).resolves.toBeNull();
  });

  it('updates permitted fields within the household', async () => {
    const mocks = makeDependencies();
    const input = { nickname: 'E' };

    await expect(
      updateFamilyMember(householdId, memberId, input, mocks.dependencies)
    ).resolves.toMatchObject({ id: memberId });
    expect(mocks.updateInHousehold).toHaveBeenCalledWith(
      householdId,
      memberId,
      input
    );

    mocks.updateInHousehold.mockResolvedValueOnce(null);
    await expect(
      updateFamilyMember(householdId, memberId, input, mocks.dependencies)
    ).resolves.toBeNull();
  });

  it('deletes only within the household and reports missing records', async () => {
    const mocks = makeDependencies();

    await expect(
      deleteFamilyMember(householdId, memberId, mocks.dependencies)
    ).resolves.toBe(true);
    expect(mocks.deleteInHousehold).toHaveBeenCalledWith(householdId, memberId);

    mocks.deleteInHousehold.mockResolvedValueOnce(false);
    await expect(
      deleteFamilyMember(householdId, memberId, mocks.dependencies)
    ).resolves.toBe(false);
  });
});
