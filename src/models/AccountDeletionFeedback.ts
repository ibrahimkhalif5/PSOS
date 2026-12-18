import { model, Schema } from 'mongoose';
import {
  accountDeletionReasonOptions,
  accountDeletionScopeOptions,
  type AccountDeletionReason,
  type AccountDeletionScope
} from '../types/accountDeletion.js';
import { accountDeletionReasonExplanationMaxLength } from '../validation/accountDeletion.js';

export interface AccountDeletionFeedback {
  scope: AccountDeletionScope;
  reason: AccountDeletionReason;
  reasonExplanation?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const accountDeletionFeedbackSchema =
  new Schema<AccountDeletionFeedback>(
    {
      scope: {
        type: String,
        required: true,
        enum: accountDeletionScopeOptions
      },
      reason: {
        type: String,
        required: true,
        enum: accountDeletionReasonOptions
      },
      reasonExplanation: {
        type: String,
        trim: true,
        required: function (this: AccountDeletionFeedback) {
          return this.reason === 'other';
        },
        minlength: 1,
        maxlength: accountDeletionReasonExplanationMaxLength
      }
    },
    {
      timestamps: true,
      collection: 'account_deletion_feedback'
    }
  );

export const AccountDeletionFeedbackModel = model<AccountDeletionFeedback>(
  'AccountDeletionFeedback',
  accountDeletionFeedbackSchema
);
