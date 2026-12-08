import { model, Schema, Types } from 'mongoose';

export interface PasswordResetToken {
  user: Types.ObjectId;
  tokenHash: string;
  createdAt: Date;
  expiresAt: Date;
  consumedAt: Date | null;
}

function omitTokenHash(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.tokenHash;
  delete serialized.__v;
  return serialized;
}

export const passwordResetTokenSchema = new Schema<PasswordResetToken>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    tokenHash: {
      type: String,
      required: true,
      select: false,
      immutable: true,
      minlength: 64,
      maxlength: 64,
      match: /^[a-f0-9]{64}$/
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
      immutable: true
    },
    expiresAt: {
      type: Date,
      required: true,
      immutable: true
    },
    consumedAt: { type: Date, default: null }
  },
  {
    toJSON: { transform: omitTokenHash },
    toObject: { transform: omitTokenHash }
  }
);

passwordResetTokenSchema.pre('validate', function validateExpiration() {
  if (
    this.createdAt instanceof Date &&
    this.expiresAt instanceof Date &&
    this.expiresAt.getTime() <= this.createdAt.getTime()
  ) {
    this.invalidate('expiresAt', 'Expiration must be later than creation.');
  }
});

passwordResetTokenSchema.index(
  { tokenHash: 1 },
  { unique: true, name: 'password_reset_token_hash_unique' }
);
passwordResetTokenSchema.index(
  { user: 1, createdAt: 1 },
  { name: 'password_reset_user_lookup' }
);
passwordResetTokenSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'password_reset_token_expiry_ttl' }
);

export const PasswordResetTokenModel = model<PasswordResetToken>(
  'PasswordResetToken',
  passwordResetTokenSchema
);
