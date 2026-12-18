import { describe, expect, it } from 'vitest';
import { validateAccountDeletionRequestInput } from './accountDeletion.js';

describe('account deletion request validation', () => {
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

  it('accepts and trims the required explanation for Other', () => {
    expect(
      validateAccountDeletionRequestInput({
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        reasonExplanation: '  A brief reason.  '
      })
    ).toEqual({
      success: true,
      value: {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        reasonExplanation: 'A brief reason.'
      }
    });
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
      { confirmDeletion: true, scope: 'account', reason: 'other' },
      'reasonExplanation'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        reasonExplanation: '   '
      },
      'reasonExplanation'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        reasonExplanation: 'x'.repeat(1_001)
      },
      'reasonExplanation'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'privacy_concerns',
        reasonExplanation: 'unexpected'
      },
      'reasonExplanation'
    ],
    [
      {
        confirmDeletion: true,
        scope: 'account',
        reason: 'other',
        currentPassword: ''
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
