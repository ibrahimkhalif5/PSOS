import { describe, expect, it } from 'vitest';
import { validateProfileUpdateInput } from './profileUpdate.js';

describe('profile update validation', () => {
  it('trims and accepts either name independently', () => {
    expect(validateProfileUpdateInput({ firstName: ' Maya ' })).toEqual({
      success: true,
      value: { firstName: 'Maya' }
    });
    expect(validateProfileUpdateInput({ lastName: ' Chen ' })).toEqual({
      success: true,
      value: { lastName: 'Chen' }
    });
  });

  it('allows clearing the optional last name with a blank string', () => {
    expect(validateProfileUpdateInput({ lastName: '   ' })).toEqual({
      success: true,
      value: { lastName: null }
    });
  });

  it.each([
    ['blank first name', { firstName: '   ' }, 'firstName'],
    ['non-string first name', { firstName: 12 }, 'firstName'],
    ['non-string last name', { lastName: null }, 'lastName']
  ])('rejects %s', (_description, input, field) => {
    expect(validateProfileUpdateInput(input)).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });

  it.each([
    ['empty body', {}],
    ['email assignment', { firstName: 'Maya', email: 'other@example.invalid' }],
    ['role assignment', { role: 'admin' }],
    ['household assignment', { householdId: '65f1a4b2c3d4e5f678901234' }],
    ['password assignment', { password: 'not-a-real-password' }]
  ])('rejects %s', (_description, input) => {
    expect(validateProfileUpdateInput(input)).toMatchObject({
      success: false
    });
  });
});
