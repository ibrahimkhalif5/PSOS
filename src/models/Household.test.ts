import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { HouseholdModel, householdSchema } from './Household.js';

describe('Household model', () => {
  it('accepts a household with only its primary account holder', async () => {
    const household = new HouseholdModel({
      ownerUserId: new Types.ObjectId()
    });

    await expect(household.validate()).resolves.toBeUndefined();
    expect(householdSchema.options.timestamps).toBe(true);
    expect(household.name).toBeUndefined();
    expect(household.cityProvince).toBeUndefined();
    expect(household.postalCode).toBeUndefined();
  });

  it('trims the optional fields shown in household setup', async () => {
    const household = new HouseholdModel({
      ownerUserId: new Types.ObjectId(),
      name: ' Chen Household ',
      cityProvince: ' Toronto, Ontario ',
      postalCode: ' M1L 0C4 '
    });

    await expect(household.validate()).resolves.toBeUndefined();
    expect(household.name).toBe('Chen Household');
    expect(household.cityProvince).toBe('Toronto, Ontario');
    expect(household.postalCode).toBe('M1L 0C4');
  });

  it('requires a User reference as the primary account holder', async () => {
    const household = new HouseholdModel({});

    await expect(household.validate()).rejects.toMatchObject({
      errors: { ownerUserId: expect.anything() }
    });
    expect(householdSchema.path('ownerUserId').options.ref).toBe('User');
    expect(householdSchema.path('ownerUserId').options.immutable).toBe(true);
  });

  it('defines an explicit unique index for one household per account', () => {
    const ownerIndex = householdSchema
      .indexes()
      .find(([fields]) => fields.ownerUserId === 1);

    expect(ownerIndex?.[1].unique).toBe(true);
    expect(ownerIndex?.[1].name).toBe('household_owner_user_unique');
  });
});
