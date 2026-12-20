import { google } from 'googleapis';
import { Types } from 'mongoose';
import {
  getConsentPolicyVersions,
  getGoogleIdentityClientId,
  GoogleOAuthConfigurationError,
  type ConsentPolicyVersions
} from '../config/env.js';
import { UserModel, type RegistrationMethod, type User } from '../models/User.js';
import type { AuthenticatedUserProfile } from './authenticateUser.js';
import type { GoogleSignInInput } from '../validation/googleSignIn.js';

interface GoogleIdentityClaims {
  sub?: unknown;
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  email?: unknown;
  email_verified?: unknown;
  given_name?: unknown;
  family_name?: unknown;
  name?: unknown;
}

interface GoogleIdentityAccount {
  _id: Types.ObjectId;
  firstName: string;
  lastName?: string;
  email: string;
  registrationMethod: RegistrationMethod;
  googleSubject?: string;
  emailVerifiedAt: Date | null;
}

type GoogleIdentityCreateInput = Pick<
  User,
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'registrationMethod'
  | 'googleSubject'
  | 'emailVerifiedAt'
  | 'ageConfirmed'
  | 'termsConsent'
  | 'privacyConsent'
>;

export interface GoogleIdentityDependencies {
  getClientId: () => string;
  getPolicyVersions: () => ConsentPolicyVersions | undefined;
  verifyCredential: (
    credential: string,
    audience: string
  ) => Promise<GoogleIdentityClaims | null>;
  findBySubject: (subject: string) => Promise<GoogleIdentityAccount | null>;
  findByEmail: (email: string) => Promise<GoogleIdentityAccount | null>;
  createAccount: (
    input: GoogleIdentityCreateInput
  ) => Promise<GoogleIdentityAccount>;
  now: () => Date;
}

export type GoogleIdentityResult =
  | {
      status: 'authenticated';
      user: AuthenticatedUserProfile;
      isNewUser: boolean;
    }
  | { status: 'configuration-missing' }
  | { status: 'configuration-mismatch' }
  | { status: 'verification-unavailable' }
  | { status: 'invalid-credential' }
  | { status: 'consent-required' }
  | { status: 'policy-configuration-missing' }
  | { status: 'account-conflict' }
  | { status: 'profile-incomplete' };

const defaultDependencies: GoogleIdentityDependencies = {
  getClientId: getGoogleIdentityClientId,
  getPolicyVersions: getConsentPolicyVersions,
  verifyCredential: async (credential, audience) => {
    const ticket = await new google.auth.OAuth2().verifyIdToken({
      idToken: credential,
      audience
    });
    return ticket.getPayload() ?? null;
  },
  findBySubject: async (subject) =>
    UserModel.findOne({ googleSubject: subject })
      .select('+googleSubject _id firstName lastName email registrationMethod emailVerifiedAt')
      .lean()
      .exec(),
  findByEmail: async (email) =>
    UserModel.findOne({ email })
      .select('_id firstName lastName email registrationMethod emailVerifiedAt')
      .lean()
      .exec(),
  createAccount: async (input) => {
    const account = await UserModel.create(input);
    return {
      _id: account._id,
      firstName: account.firstName,
      lastName: account.lastName,
      email: account.email,
      registrationMethod: account.registrationMethod,
      googleSubject: account.googleSubject,
      emailVerifiedAt: account.emailVerifiedAt
    };
  },
  now: () => new Date()
};

function isValidClaims(
  claims: GoogleIdentityClaims | null,
  now: Date
): claims is GoogleIdentityClaims & {
  sub: string;
  email: string;
  email_verified: true;
} {
  if (!claims) return false;

  const validIssuer =
    claims.iss === 'accounts.google.com' ||
    claims.iss === 'https://accounts.google.com';
  const validSubject =
    typeof claims.sub === 'string' &&
    claims.sub.trim().length > 0 &&
    claims.sub.trim() === claims.sub &&
    claims.sub.length <= 255;
  const email =
    typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : '';
  const validEmail =
    email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validExpiration =
    typeof claims.exp === 'number' && claims.exp > Math.floor(now.getTime() / 1000);

  return (
    validIssuer &&
    validSubject &&
    validEmail &&
    claims.email_verified === true &&
    validExpiration
  );
}

function getProfile(account: GoogleIdentityAccount): AuthenticatedUserProfile | null {
  if (!(account.emailVerifiedAt instanceof Date)) return null;
  return {
    id: account._id.toString(),
    firstName: account.firstName,
    ...(account.lastName ? { lastName: account.lastName } : {}),
    email: account.email,
    emailVerified: true
  };
}

function getNames(claims: GoogleIdentityClaims): {
  firstName: string;
  lastName?: string;
} | null {
  const fullName = typeof claims.name === 'string' ? claims.name.trim() : '';
  const firstName =
    (typeof claims.given_name === 'string' ? claims.given_name.trim() : '') ||
    fullName.split(/\s+/)[0] ||
    '';
  const lastName =
    (typeof claims.family_name === 'string' ? claims.family_name.trim() : '') ||
    fullName.split(/\s+/).slice(1).join(' ');

  if (!firstName || firstName.length > 100 || lastName.length > 100) return null;
  return { firstName, ...(lastName ? { lastName } : {}) };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}

export async function authenticateWithGoogle(
  input: GoogleSignInInput,
  dependencies: GoogleIdentityDependencies = defaultDependencies
): Promise<GoogleIdentityResult> {
  let audience: string;
  try {
    audience = dependencies.getClientId();
  } catch (error) {
    if (error instanceof GoogleOAuthConfigurationError) {
      return { status: 'configuration-missing' };
    }
    throw error;
  }

  let claims: GoogleIdentityClaims | null;
  try {
    claims = await dependencies.verifyCredential(input.credential, audience);
  } catch (error) {
    const verificationError =
      error instanceof Error ? error.message : '';
    if (
      verificationError ===
      'Wrong recipient, payload audience != requiredAudience'
    ) {
      return { status: 'configuration-mismatch' };
    }
    if (
      verificationError.startsWith(
        'Failed to retrieve verification certificates:'
      )
    ) {
      return { status: 'verification-unavailable' };
    }
    return { status: 'invalid-credential' };
  }

  if (claims && claims.aud !== audience) {
    return { status: 'configuration-mismatch' };
  }
  const now = dependencies.now();
  if (!isValidClaims(claims, now)) {
    return { status: 'invalid-credential' };
  }

  const email = claims.email.trim().toLowerCase();
  const existingGoogleAccount = await dependencies.findBySubject(claims.sub);
  if (existingGoogleAccount) {
    const profile = getProfile(existingGoogleAccount);
    if (
      existingGoogleAccount.registrationMethod !== 'google' ||
      existingGoogleAccount.email.toLowerCase() !== email ||
      !profile
    ) {
      return { status: 'account-conflict' };
    }
    return { status: 'authenticated', user: profile, isNewUser: false };
  }

  if (await dependencies.findByEmail(email)) {
    return { status: 'account-conflict' };
  }

  if (
    input.ageConfirmed !== true ||
    input.acceptTermsOfService !== true ||
    input.acceptPrivacyPolicy !== true
  ) {
    return { status: 'consent-required' };
  }

  const policyVersions = dependencies.getPolicyVersions();
  if (!policyVersions) return { status: 'policy-configuration-missing' };

  const names = getNames(claims);
  if (!names) return { status: 'profile-incomplete' };

  const acceptedAt = now;
  try {
    const account = await dependencies.createAccount({
      ...names,
      email,
      registrationMethod: 'google',
      googleSubject: claims.sub,
      emailVerifiedAt: acceptedAt,
      ageConfirmed: true,
      termsConsent: {
        version: policyVersions.termsOfService,
        acceptedAt
      },
      privacyConsent: {
        version: policyVersions.privacyPolicy,
        acceptedAt
      }
    });
    const profile = getProfile(account);
    if (!profile) return { status: 'account-conflict' };
    return { status: 'authenticated', user: profile, isNewUser: true };
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;

    const racedAccount = await dependencies.findBySubject(claims.sub);
    const profile = racedAccount ? getProfile(racedAccount) : null;
    if (
      racedAccount?.registrationMethod === 'google' &&
      racedAccount.email.toLowerCase() === email &&
      profile
    ) {
      return { status: 'authenticated', user: profile, isNewUser: false };
    }
    return { status: 'account-conflict' };
  }
}
