import { model, Schema } from 'mongoose';

export type RegistrationMethod = 'email_password' | 'google';

export interface ConsentRecord {
  version: string;
  acceptedAt: Date;
}

export interface User {
  firstName: string;
  lastName?: string;
  email: string;
  registrationMethod: RegistrationMethod;
  googleSubject?: string;
  passwordHash?: string;
  emailVerifiedAt: Date | null;
  ageConfirmed: boolean;
  termsConsent: ConsentRecord;
  privacyConsent: ConsentRecord;
  createdAt: Date;
  updatedAt: Date;
}

const consentRecordSchema = new Schema<ConsentRecord>(
  {
    version: { type: String, required: true, trim: true, minlength: 1 },
    acceptedAt: { type: Date, required: true }
  },
  { _id: false }
);

function omitAuthenticationFields(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.passwordHash;
  delete serialized.registrationMethod;
  delete serialized.googleSubject;
  delete serialized.__v;
  return serialized;
}

export const userSchema = new Schema<User>(
  {
    firstName: { type: String, required: true, trim: true, minlength: 1 },
    lastName: { type: String, trim: true },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    },
    registrationMethod: {
      type: String,
      required: true,
      enum: ['email_password', 'google']
    },
    googleSubject: {
      type: String,
      select: false,
      minlength: 1,
      maxlength: 255
    },
    passwordHash: {
      type: String,
      select: false,
      required: function (this: User) {
        return this.registrationMethod === 'email_password';
      },
      minlength: 1
    },
    emailVerifiedAt: { type: Date, default: null },
    ageConfirmed: { type: Boolean, required: true, default: false },
    termsConsent: { type: consentRecordSchema, required: true },
    privacyConsent: { type: consentRecordSchema, required: true }
  },
  {
    timestamps: true,
    toJSON: { transform: omitAuthenticationFields },
    toObject: { transform: omitAuthenticationFields }
  }
);

userSchema.index({ email: 1 }, { unique: true, name: 'email_unique' });
userSchema.index(
  { googleSubject: 1 },
  { unique: true, sparse: true, name: 'google_subject_unique' }
);

export const UserModel = model<User>('User', userSchema);
