import { model, Schema } from 'mongoose';
import {
  accountDeletionReasonOptions,
  accountDeletionScopeOptions,
  type AccountDeletionReason,
  type AccountDeletionScope
} from '../types/accountDeletion.js';

export interface AccountDeletionFeedback {
  scope: AccountDeletionScope;
  reason: AccountDeletionReason;
  explanation?: string;
  submittedAt: Date;
}

export const accountDeletionFeedbackSchema =
  new Schema<AccountDeletionFeedback>(
    {
      scope: {
        type: String,
        enum: accountDeletionScopeOptions,
        required: true,
        immutable: true
      },
      reason: {
        type: String,
        enum: accountDeletionReasonOptions,
        required: true,
        immutable: true
      },
      explanation: {
        type: String,
        trim: true,
        maxlength: 2_000,
        immutable: true
      },
      submittedAt: {
        type: Date,
        required: true,
        immutable: true
      }
    },
    {
      collection: 'account_deletion_feedback',
      timestamps: false,
      versionKey: false
    }
  );

export const AccountDeletionFeedbackModel = model<AccountDeletionFeedback>(
  'AccountDeletionFeedback',
  accountDeletionFeedbackSchema
);
