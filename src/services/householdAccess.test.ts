import { describe, expect, it, vi } from 'vitest';
import type { HouseholdResponse } from './households.js';
import {
  resolveHouseholdAccess,
  type HouseholdAccessDependencies
} from './householdAccess.js';

const userId = '65f1a4b2c3d4e5f678901234';
const household: HouseholdResponse = {
  id: '65f1a4b2c3d4e5f678901240',
  name: 'Chen Household',
  createdAt: new Date(),
  updatedAt: new Date()
};

function dependencies(
  overrides: Partial<HouseholdAccessDependencies> = {}
) {
  return {
    findOwnedHousehold: vi.fn(async () => null),
    findAcceptedMembership: vi.fn(async () => null),
    findHouseholdById: vi.fn(async () => null),
    ...overrides
  };
}

describe('resolveHouseholdAccess', () => {
  it('resolves the existing household owner without requiring membership data', async () => {
    const deps = dependencies({
      findOwnedHousehold: vi.fn(async () => household)
    });

    await expect(resolveHouseholdAccess(userId, deps)).resolves.toEqual({
      household,
      role: 'owner'
    });
    expect(deps.findAcceptedMembership).not.toHaveBeenCalled();
  });

  it('grants access through a currently accepted membership', async () => {
    const deps = dependencies({
      findAcceptedMembership: vi.fn(async () => ({
        householdId: household.id
      })),
      findHouseholdById: vi.fn(async () => household)
    });

    await expect(resolveHouseholdAccess(userId, deps)).resolves.toEqual({
      household,
      role: 'coparent'
    });
    expect(deps.findAcceptedMembership).toHaveBeenCalledWith(userId);
  });

  it('resolves a co-parent only to the household referenced by their accepted membership', async () => {
    const otherHousehold: HouseholdResponse = {
      ...household,
      id: '65f1a4b2c3d4e5f678901241',
      name: 'Other Household'
    };
    const deps = dependencies({
      findAcceptedMembership: vi.fn(async (requestedUserId: string) =>
        requestedUserId === userId
          ? { householdId: otherHousehold.id }
          : null
      ),
      findHouseholdById: vi.fn(async (requestedHouseholdId: string) =>
        requestedHouseholdId === otherHousehold.id ? otherHousehold : null
      )
    });

    await expect(resolveHouseholdAccess(userId, deps)).resolves.toEqual({
      household: otherHousehold,
      role: 'coparent'
    });
    expect(deps.findHouseholdById).toHaveBeenCalledWith(otherHousehold.id);
  });

  it('denies access when there is no accepted membership or its household is gone', async () => {
    const noMembership = dependencies();
    await expect(
      resolveHouseholdAccess(userId, noMembership)
    ).resolves.toBeNull();

    const removedOrStale = dependencies({
      findAcceptedMembership: vi.fn(async () => ({
        householdId: household.id
      })),
      findHouseholdById: vi.fn(async () => null)
    });
    await expect(
      resolveHouseholdAccess(userId, removedOrStale)
    ).resolves.toBeNull();
  });

  it('rejects malformed session user IDs before database access', async () => {
    const deps = dependencies();

    await expect(resolveHouseholdAccess('invalid', deps)).resolves.toBeNull();
    expect(deps.findOwnedHousehold).not.toHaveBeenCalled();
  });
});
