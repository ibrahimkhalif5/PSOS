import { Types } from 'mongoose';
import { describe, expect, it, vi } from 'vitest';
import type {
  HouseholdDependencies,
  HouseholdRecord
} from './households.js';
import { createHousehold, getHouseholdForOwner } from './households.js';

const ownerUserId = '65f1a4b2c3d4e5f678901234';
const householdRecord: HouseholdRecord = {
  _id: new Types.ObjectId('65f1a4b2c3d4e5f678901235'),
  ownerUserId: new Types.ObjectId(ownerUserId),
  name: 'Chen Household',
  cityProvince: 'Toronto, Ontario',
  postalCode: 'M1L 0C4',
  createdAt: new Date('2026-11-25T12:00:00.000Z'),
  updatedAt: new Date('2026-11-25T12:00:00.000Z')
};

function makeDependencies(
  overrides: Partial<HouseholdDependencies> = {}
) {
  const findByOwnerId = vi.fn(
    overrides.findByOwnerId ?? (async () => null)
  );
  const hasAcceptedMembership = vi.fn(
    overrides.hasAcceptedMembership ?? (async () => false)
  );
  const createForOwner = vi.fn(
    overrides.createForOwner ?? (async () => householdRecord)
  );
  const dependencies: HouseholdDependencies = {
    findByOwnerId,
    hasAcceptedMembership,
    createForOwner
  };

  return { dependencies, findByOwnerId, hasAcceptedMembership, createForOwner };
}

describe('createHousehold', () => {
  it('creates a household for the authenticated owner and returns a safe representation', async () => {
    const mocks = makeDependencies();
    const input = {
      name: 'Chen Household',
      cityProvince: 'Toronto, Ontario',
      postalCode: 'M1L 0C4'
    };

    const result = await createHousehold(
      ownerUserId,
      input,
      mocks.dependencies
    );

    expect(result).toEqual({
      status: 'created',
      household: {
        id: householdRecord._id.toString(),
        name: householdRecord.name,
        cityProvince: householdRecord.cityProvince,
        postalCode: householdRecord.postalCode,
        createdAt: householdRecord.createdAt,
        updatedAt: householdRecord.updatedAt
      }
    });
    expect(mocks.findByOwnerId).toHaveBeenCalledWith(ownerUserId);
    expect(mocks.hasAcceptedMembership).toHaveBeenCalledWith(ownerUserId);
    expect(mocks.createForOwner).toHaveBeenCalledWith(ownerUserId, input);
    expect(result.status === 'created' && result.household).not.toHaveProperty(
      'ownerUserId'
    );
  });

  it('rejects a second household for an owner before creating it', async () => {
    const mocks = makeDependencies({
      findByOwnerId: async () => householdRecord
    });
    await expect(
      createHousehold(ownerUserId, {}, mocks.dependencies)
    ).resolves.toEqual({ status: 'already-exists' });
    expect(mocks.createForOwner).not.toHaveBeenCalled();
  });

  it('prevents an accepted co-parent from creating a second household', async () => {
    const mocks = makeDependencies({
      hasAcceptedMembership: async () => true
    });

    await expect(
      createHousehold(ownerUserId, {}, mocks.dependencies)
    ).resolves.toEqual({ status: 'already-exists' });
    expect(mocks.createForOwner).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique-index conflict to the same duplicate result', async () => {
    const mocks = makeDependencies({
      createForOwner: async () => {
        throw Object.assign(new Error('duplicate household owner'), {
          code: 11000
        });
      }
    });

    await expect(
      createHousehold(ownerUserId, {}, mocks.dependencies)
    ).resolves.toEqual({ status: 'already-exists' });
  });

  it('propagates unexpected persistence errors', async () => {
    const mocks = makeDependencies({
      findByOwnerId: async () => {
        throw new Error('database connection failure');
      }
    });

    await expect(
      createHousehold(ownerUserId, {}, mocks.dependencies)
    ).rejects.toThrow('database connection failure');
  });
});

describe('getHouseholdForOwner', () => {
  it('looks up only the supplied owner and returns no owner identifier', async () => {
    const mocks = makeDependencies({
      findByOwnerId: async (requestedOwnerId) =>
        requestedOwnerId === ownerUserId ? householdRecord : null
    });

    const result = await getHouseholdForOwner(ownerUserId, mocks.dependencies);

    expect(mocks.findByOwnerId).toHaveBeenCalledWith(ownerUserId);
    expect(result).toMatchObject({
      id: householdRecord._id.toString(),
      name: 'Chen Household'
    });
    expect(result).not.toHaveProperty('ownerUserId');
    await expect(
      getHouseholdForOwner('65f1a4b2c3d4e5f678901236', mocks.dependencies)
    ).resolves.toBeNull();
  });
});
