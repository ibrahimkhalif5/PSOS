import { Types, type UpdateQuery } from 'mongoose';
import { UserModel, type RegistrationMethod, type User } from '../models/User.js';
import { verifyPassword } from './passwordHasher.js';
import type { ProfileUpdateInput } from '../validation/profileUpdate.js';

export interface AccountProfileRecord {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string;
  email: string;
  emailVerifiedAt: Date | null;
}

export interface LoginAccountRecord extends AccountProfileRecord {
  registrationMethod: RegistrationMethod;
  passwordHash?: string;
}

export interface AuthenticatedUserProfile {
  id: string;
  firstName: string;
  lastName?: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticateUserDependencies {
  findAccount: (email: string) => Promise<LoginAccountRecord | null>;
  verifyPassword: (password: string, passwordHash: string) => Promise<boolean>;
  findProfile: (userId: string) => Promise<AccountProfileRecord | null>;
  updateProfile: (
    userId: string,
    input: ProfileUpdateInput
  ) => Promise<AccountProfileRecord | null>;
}

export type AuthenticateUserResult =
  | { status: 'invalid-credentials' }
  | { status: 'email-not-verified' }
  | { status: 'authenticated'; user: AuthenticatedUserProfile };

const dummyPasswordHash =
  'pbkdf2-sha256$600000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const defaultDependencies: AuthenticateUserDependencies = {
  findAccount: async (email) =>
    UserModel.findOne({ email })
      .select('+passwordHash _id firstName lastName email registrationMethod emailVerifiedAt')
      .lean()
      .exec(),
  verifyPassword,
  findProfile: async (userId) => {
    if (!/^[a-f\d]{24}$/i.test(userId)) return null;

    return UserModel.findById(userId)
      .select('_id firstName lastName email emailVerifiedAt')
      .lean()
      .exec();
  },
  updateProfile: async (userId, input) => {
    if (!/^[a-f\d]{24}$/i.test(userId)) return null;

    const set: Partial<Pick<User, 'firstName' | 'lastName'>> = {};
    if (input.firstName !== undefined) set.firstName = input.firstName;
    if (typeof input.lastName === 'string') set.lastName = input.lastName;

    const update: UpdateQuery<User> = {};
    if (Object.keys(set).length > 0) update.$set = set;
    if (input.lastName === null) update.$unset = { lastName: 1 };
    if (Object.keys(update).length === 0) return null;

    return UserModel.findByIdAndUpdate(
      new Types.ObjectId(userId),
      update,
      { new: true, runValidators: true }
    )
      .select('_id firstName lastName email emailVerifiedAt')
      .lean()
      .exec();
  }
};

function toProfile(account: AccountProfileRecord): AuthenticatedUserProfile {
  return {
    id: account._id.toString(),
    firstName: account.firstName,
    ...(account.lastName ? { lastName: account.lastName } : {}),
    email: account.email,
    emailVerified: account.emailVerifiedAt instanceof Date
  };
}

export async function authenticateUserWithEmailPassword(
  email: string,
  password: string,
  dependencies: AuthenticateUserDependencies = defaultDependencies
): Promise<AuthenticateUserResult> {
  const account = await dependencies.findAccount(email);
  const supportsPasswordLogin =
    account?.registrationMethod === 'email_password' &&
    typeof account.passwordHash === 'string';
  const passwordHash = supportsPasswordLogin
    ? account?.passwordHash
    : undefined;
  const passwordMatches = await dependencies.verifyPassword(
    password,
    passwordHash ?? dummyPasswordHash
  );

  if (!account || !supportsPasswordLogin || !passwordMatches) {
    return { status: 'invalid-credentials' };
  }

  if (!(account.emailVerifiedAt instanceof Date)) {
    return { status: 'email-not-verified' };
  }

  return { status: 'authenticated', user: toProfile(account) };
}

export async function getAuthenticatedUserProfile(
  userId: string,
  dependencies: AuthenticateUserDependencies = defaultDependencies
): Promise<AuthenticatedUserProfile | null> {
  if (!/^[a-f\d]{24}$/i.test(userId)) return null;
  const account = await dependencies.findProfile(userId);
  return account ? toProfile(account) : null;
}

export async function updateAuthenticatedUserProfile(
  userId: string,
  input: ProfileUpdateInput,
  dependencies: AuthenticateUserDependencies = defaultDependencies
): Promise<AuthenticatedUserProfile | null> {
  if (!/^[a-f\d]{24}$/i.test(userId)) return null;
  const account = await dependencies.updateProfile(userId, input);
  return account ? toProfile(account) : null;
}
