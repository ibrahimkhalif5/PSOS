import { model, Schema, Types } from 'mongoose';

export interface Household {
  ownerUserId: Types.ObjectId;
  name?: string;
  cityProvince?: string;
  postalCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const householdSchema = new Schema<Household>(
  {
    ownerUserId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    name: { type: String, trim: true, minlength: 1 },
    cityProvince: { type: String, trim: true, minlength: 1 },
    postalCode: { type: String, trim: true, minlength: 1 }
  },
  { timestamps: true }
);

householdSchema.index(
  { ownerUserId: 1 },
  { unique: true, name: 'household_owner_user_unique' }
);

export const HouseholdModel = model<Household>('Household', householdSchema);
