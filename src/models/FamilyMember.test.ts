import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  FamilyMemberModel,
  familyMemberSchema
} from './FamilyMember.js';

describe('FamilyMember model', () => {
  it('accepts a household member with a name and optional product fields', async () => {
    const familyMember = new FamilyMemberModel({
      householdId: new Types.ObjectId(),
      name: 'Ella',
      nickname: 'Ellie',
      relationship: 'child',
      school: 'Maple Grove School'
    });

    await expect(familyMember.validate()).resolves.toBeUndefined();
    expect(familyMemberSchema.options.timestamps).toBe(true);
    expect(familyMember.householdId).toBeInstanceOf(Types.ObjectId);
  });

  it('does not require a nickname, relationship, or school', async () => {
    const familyMember = new FamilyMemberModel({
      householdId: new Types.ObjectId(),
      name: 'Grandma'
    });

    await expect(familyMember.validate()).resolves.toBeUndefined();
    expect(familyMember.nickname).toBeUndefined();
    expect(familyMember.relationship).toBeUndefined();
    expect(familyMember.school).toBeUndefined();
  });

  it('requires a non-empty name and household reference', async () => {
    const familyMember = new FamilyMemberModel({
      householdId: undefined,
      name: ' '
    });

    await expect(familyMember.validate()).rejects.toMatchObject({
      errors: {
        householdId: expect.anything(),
        name: expect.anything()
      }
    });
  });

  it('accepts a supported relationship category and rejects unknown values', async () => {
    const familyMember = new FamilyMemberModel({
      householdId: new Types.ObjectId(),
      name: 'Ella',
      relationship: 'child'
    });

    await expect(familyMember.validate()).resolves.toBeUndefined();

    const invalidMember = new FamilyMemberModel({
      householdId: new Types.ObjectId(),
      name: 'Ella',
      relationship: 'neighbor'
    });
    await expect(invalidMember.validate()).rejects.toMatchObject({
      errors: { relationship: expect.anything() }
    });
  });

  it('indexes members by household without globally deduplicating names', () => {
    const householdIndex = familyMemberSchema
      .indexes()
      .find(([fields]) => fields.householdId === 1);

    expect(householdIndex?.[0]).toEqual({ householdId: 1, createdAt: 1 });
    expect(householdIndex?.[1].unique).not.toBe(true);
  });
});
