import { describe, expect, it } from 'vitest';
import { AccountDeletionFeedbackModel } from './AccountDeletionFeedback.js';

describe('account deletion feedback schema', () => {
  it('stores anonymous feedback with a bounded explanation and no user reference', async () => {
    const feedback = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'other',
      explanation: 'A brief explanation.',
      submittedAt: new Date('2026-12-18T12:00:00.000Z')
    });

    await expect(feedback.validate()).resolves.toBeUndefined();
    expect(feedback.toObject()).not.toHaveProperty('userId');
    expect(feedback.toObject()).not.toHaveProperty('email');
  });

  it('rejects unsupported reasons and overlong explanations', async () => {
    const invalidReason = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'free_text',
      submittedAt: new Date()
    });
    const longExplanation = new AccountDeletionFeedbackModel({
      scope: 'account',
      reason: 'other',
      explanation: 'x'.repeat(2_001),
      submittedAt: new Date()
    });

    await expect(invalidReason.validate()).rejects.toHaveProperty(
      'errors.reason'
    );
    await expect(longExplanation.validate()).rejects.toHaveProperty(
      'errors.explanation'
    );
  });
});
