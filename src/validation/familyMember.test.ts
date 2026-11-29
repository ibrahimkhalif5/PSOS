import { describe, expect, it } from 'vitest';
import {
  validateCreateFamilyMemberInput,
  validateUpdateFamilyMemberInput
} from './familyMember.js';

describe('family member input validation', () => {
  it('requires a name when creating a member and accepts optional fields', () => {
    expect(
      validateCreateFamilyMemberInput({
        name: ' Ella ',
        nickname: ' Ellie ',
        relationship: 'child',
        school: ' Maple Grove School '
      })
    ).toEqual({
      success: true,
      value: {
        name: 'Ella',
        nickname: 'Ellie',
        relationship: 'child',
        school: 'Maple Grove School'
      }
    });
    expect(validateCreateFamilyMemberInput({ nickname: 'Ellie' })).toMatchObject({
      success: false,
      errors: { name: expect.any(String) }
    });
  });

  it('rejects unknown household identifiers and unsupported relationship values', () => {
    expect(
      validateCreateFamilyMemberInput({
        name: 'Ella',
        householdId: '65f1a4b2c3d4e5f678901234'
      })
    ).toMatchObject({ success: false, errors: { body: expect.any(String) } });
    expect(
      validateCreateFamilyMemberInput({
        name: 'Ella',
        relationship: 'neighbor'
      })
    ).toMatchObject({
      success: false,
      errors: { relationship: expect.any(String) }
    });
  });

  it('requires at least one valid field when updating and supports clearing optional fields', () => {
    expect(validateUpdateFamilyMemberInput({})).toMatchObject({
      success: false
    });
    expect(
      validateUpdateFamilyMemberInput({
        nickname: ' ',
        relationship: null
      })
    ).toEqual({
      success: true,
      value: {
        nickname: null,
        relationship: null
      }
    });
  });

  it('rejects invalid update values and protected fields', () => {
    expect(
      validateUpdateFamilyMemberInput({
        householdId: '65f1a4b2c3d4e5f678901234'
      })
    ).toMatchObject({
      success: false,
      errors: { body: expect.any(String) }
    });
    expect(
      validateUpdateFamilyMemberInput({
        name: ' '
      })
    ).toMatchObject({
      success: false,
      errors: { name: expect.any(String) }
    });
  });
});
