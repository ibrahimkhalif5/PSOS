import { describe, expect, it } from 'vitest';
import { validateCreateHouseholdInput } from './createHousehold.js';

describe('validateCreateHouseholdInput', () => {
  it('allows the optional household details to be omitted', () => {
    expect(validateCreateHouseholdInput({})).toEqual({
      success: true,
      value: {}
    });
  });

  it('trims supplied fields and treats blank optional fields as omitted', () => {
    expect(
      validateCreateHouseholdInput({
        name: ' Chen Household ',
        cityProvince: ' Toronto, Ontario ',
        postalCode: '  '
      })
    ).toEqual({
      success: true,
      value: {
        name: 'Chen Household',
        cityProvince: 'Toronto, Ontario'
      }
    });
  });

  it('rejects client-supplied owner identifiers and other unknown fields', () => {
    expect(
      validateCreateHouseholdInput({
        name: 'Chen Household',
        ownerUserId: '65f1a4b2c3d4e5f678901234'
      })
    ).toEqual({
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    });
  });

  it('rejects non-string household values', () => {
    expect(
      validateCreateHouseholdInput({
        name: 123
      })
    ).toEqual({
      success: false,
      errors: { name: 'Must be a string.' }
    });
  });
});
