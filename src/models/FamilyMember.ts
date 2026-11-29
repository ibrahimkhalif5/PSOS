import { model, Schema, Types } from 'mongoose';

export const familyMemberRelationships = [
  'child',
  'partner',
  'parent',
  'self',
  'other'
] as const;

export type FamilyMemberRelationship =
  (typeof familyMemberRelationships)[number];

export interface FamilyMember {
  householdId: Types.ObjectId;
  name: string;
  nickname?: string;
  relationship?: FamilyMemberRelationship;
  school?: string;
  createdAt: Date;
  updatedAt: Date;
}

export const familyMemberSchema = new Schema<FamilyMember>(
  {
    householdId: {
      type: Schema.Types.ObjectId,
      ref: 'Household',
      required: true,
      immutable: true
    },
    name: { type: String, required: true, trim: true, minlength: 1 },
    nickname: { type: String, trim: true, minlength: 1 },
    relationship: {
      type: String,
      enum: familyMemberRelationships
    },
    school: { type: String, trim: true, minlength: 1 }
  },
  { timestamps: true }
);

familyMemberSchema.index(
  { householdId: 1, createdAt: 1 },
  { name: 'family_member_household_created_at' }
);

export const FamilyMemberModel = model<FamilyMember>(
  'FamilyMember',
  familyMemberSchema
);
