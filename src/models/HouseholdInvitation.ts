import { model, Schema, Types } from 'mongoose';

export type HouseholdInvitationStatus =
  | 'pending'
  | 'accepted'
  | 'cancelled'
  | 'expired'
  | 'closed';

export interface HouseholdInvitation {
  householdId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  invitedEmail: string;
  tokenHash: string;
  active: boolean;
  status: HouseholdInvitationStatus;
  expiresAt: Date;
  acceptedBy?: Types.ObjectId;
  acceptedAt?: Date;
  cancelledAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

function omitTokenHash(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.tokenHash;
  delete serialized.__v;
  return serialized;
}

export const householdInvitationSchema = new Schema<HouseholdInvitation>(
  {
    householdId: {
      type: Schema.Types.ObjectId,
      ref: 'Household',
      required: true,
      immutable: true
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    invitedEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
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
    active: {
      type: Boolean,
      required: true,
      default: true,
      select: false
    },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'cancelled', 'expired', 'closed'],
      required: true,
      default: 'pending'
    },
    expiresAt: { type: Date, required: true, immutable: true },
    acceptedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    acceptedAt: Date,
    cancelledAt: Date
  },
  {
    timestamps: true,
    toJSON: { transform: omitTokenHash },
    toObject: { transform: omitTokenHash }
  }
);

householdInvitationSchema.index(
  { tokenHash: 1 },
  { unique: true, name: 'household_invitation_token_hash_unique' }
);
householdInvitationSchema.index(
  { householdId: 1 },
  {
    unique: true,
    name: 'household_one_active_invitation_or_coparent_unique',
    partialFilterExpression: { active: true }
  }
);
householdInvitationSchema.index(
  { householdId: 1, createdAt: -1 },
  { name: 'household_invitation_history' }
);

export const HouseholdInvitationModel = model<HouseholdInvitation>(
  'HouseholdInvitation',
  householdInvitationSchema
);
