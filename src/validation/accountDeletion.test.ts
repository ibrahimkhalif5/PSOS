import { describe, expect, it } from 'vitest';
import { validateAccountDeletionRequestInput } from './accountDeletion.js';

describe('account deletion request validation', () => {
  it.each([undefined, ''])('accepts an omitted or empty password (%s)', (currentPassword) => {
    expect(
      validateAccountDeletionRequestInput({
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        ...(currentPassword === undefined ? {} : { currentPassword })
      }).success
    ).toBe(true);
  });

  it('accepts a confirmed request with a predefined reason and scope', () => {
    expect(
      validateAccountDeletionRequestInput({
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        currentPassword: 'P@ssw0rd-Example'
      })
    ).toEqual({
      success: true,
      value: {
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        currentPassword: 'P@ssw0rd-Example'
      }
    });
  });

  it.each([undefined, ''])('accepts an omitted or empty password', (currentPassword) => {
    expect(
      validateAccountDeletionRequestInput({
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        ...(currentPassword === undefined ? {} : { currentPassword })
      }).success
    ).toBe(true);
  });

  it.each([
    [{ scope: 'account', reason: 'other' }, 'confirmDeletion'],
    [
      { confirmDeletion: true, scope: 'all_data', reason: 'other' },
      'scope'
    ],
    [
      { confirmDeletion: true, scope: 'account', reason: 'free_text' },
      'reason'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        userId: '65f1a4b2c3d4e5f678901234'
      },
      'body'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        currentPassword: 123
      },
      'currentPassword'
    ]
  ])('rejects invalid request data', (input, field) => {
    expect(validateAccountDeletionRequestInput(input)).toMatchObject({
      success: false,
      errors: { [field]: expect.any(String) }
    });
  });
});
