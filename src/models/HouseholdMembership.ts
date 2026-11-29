import { model, Schema, Types } from 'mongoose';

export type HouseholdMembershipStatus = 'accepted' | 'removed';

export interface HouseholdMembership {
  householdId: Types.ObjectId;
  userId: Types.ObjectId;
  invitationId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  status: HouseholdMembershipStatus;
  invitedAt: Date;
  acceptedAt: Date;
  removedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export const householdMembershipSchema = new Schema<HouseholdMembership>(
  {
    householdId: {
      type: Schema.Types.ObjectId,
      ref: 'Household',
      required: true,
      immutable: true
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    invitationId: {
      type: Schema.Types.ObjectId,
      ref: 'HouseholdInvitation',
      required: true
    },
    invitedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    status: {
      type: String,
      enum: ['accepted', 'removed'],
      required: true,
      default: 'accepted'
    },
    invitedAt: { type: Date, required: true },
    acceptedAt: { type: Date, required: true },
    removedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

householdMembershipSchema.index(
  { householdId: 1, userId: 1 },
  { unique: true, name: 'household_membership_pair_unique' }
);
householdMembershipSchema.index(
  { householdId: 1 },
  {
    unique: true,
    name: 'household_one_coparent_unique',
    partialFilterExpression: { status: 'accepted' }
  }
);
householdMembershipSchema.index(
  { userId: 1 },
  {
    unique: true,
    name: 'user_one_active_household_membership_unique',
    partialFilterExpression: { status: 'accepted' }
  }
);

export const HouseholdMembershipModel = model<HouseholdMembership>(
  'HouseholdMembership',
  householdMembershipSchema
);
