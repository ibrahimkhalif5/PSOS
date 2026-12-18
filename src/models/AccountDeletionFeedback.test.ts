import { describe, expect, it } from 'vitest';
import {
  AccountDeletionFeedbackModel,
  accountDeletionFeedbackSchema
} from './AccountDeletionFeedback.js';

describe('AccountDeletionFeedback model', () => {
  it('stores bounded feedback without an account reference', async () => {
    const feedback = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'other',
      reasonExplanation: '  A brief explanation.  '
    });

    await expect(feedback.validate()).resolves.toBeUndefined();
    expect(feedback.reasonExplanation).toBe('A brief explanation.');
    expect(feedback.toObject()).not.toHaveProperty('userId');
    expect(accountDeletionFeedbackSchema.path('userId')).toBeUndefined();
    expect(accountDeletionFeedbackSchema.options.timestamps).toBe(true);
    expect(accountDeletionFeedbackSchema.options.collection).toBe(
      'account_deletion_feedback'
    );
  });

  it('requires Other explanations and rejects invalid feedback values', async () => {
    const missingExplanation = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'other'
    });
    const invalidReason = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'free_text'
    });

    await expect(missingExplanation.validate()).rejects.toMatchObject({
      errors: { reasonExplanation: expect.anything() }
    });
    await expect(invalidReason.validate()).rejects.toMatchObject({
      errors: { reason: expect.anything() }
    });
  });
});
