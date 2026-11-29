import { Types } from 'mongoose';
import { UserModel, type RegistrationMethod } from '../models/User.js';
import { verifyPassword } from './passwordHasher.js';

export interface AccountProfileRecord {
  _id: Types.ObjectId;
  firstName: string;
  lastName: string;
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
  lastName: string;
  email: string;
  emailVerified: boolean;
}

export interface AuthenticateUserDependencies {
  findAccount: (email: string) => Promise<LoginAccountRecord | null>;
  verifyPassword: (password: string, passwordHash: string) => Promise<boolean>;
  findProfile: (userId: string) => Promise<AccountProfileRecord | null>;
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
  }
};

function toProfile(account: AccountProfileRecord): AuthenticatedUserProfile {
  return {
    id: account._id.toString(),
    firstName: account.firstName,
    lastName: account.lastName,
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
