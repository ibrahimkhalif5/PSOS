import { getConsentPolicyVersions } from '../config/env.js';
import { UserModel, type ConsentRecord, type User } from '../models/User.js';
import type { RegistrationInput } from '../validation/registerUser.js';
import { hashPassword } from './passwordHasher.js';

export type NewRegisteredUser = Omit<
  User,
  'createdAt' | 'updatedAt' | 'passwordHash' | 'termsConsent' | 'privacyConsent'
> & {
  passwordHash: string;
  termsConsent: ConsentRecord;
  privacyConsent: ConsentRecord;
};

export interface RegistrationDependencies {
  getPolicyVersions: () =>
    | { termsOfService: string; privacyPolicy: string }
    | undefined;
  hashPassword: (password: string) => Promise<string>;
  persistUser: (user: NewRegisteredUser) => Promise<{ id: string; email: string }>;
}

export type RegistrationResult =
  | { status: 'created'; id: string; email: string }
  | { status: 'policy-configuration-missing' }
  | { status: 'duplicate' };

const defaultDependencies: RegistrationDependencies = {
  getPolicyVersions: () => getConsentPolicyVersions(),
  hashPassword,
  persistUser: async (newUser) => {
    const user = await UserModel.create(newUser);
    return { id: user.id, email: user.email };
  }
};

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}

export async function registerUser(
  input: RegistrationInput,
  dependencies: RegistrationDependencies = defaultDependencies
): Promise<RegistrationResult> {
  const policyVersions = dependencies.getPolicyVersions();
  if (!policyVersions) return { status: 'policy-configuration-missing' };

  const passwordHash = await dependencies.hashPassword(input.password);
  const consentAcceptedAt = new Date();

  try {
    const user = await dependencies.persistUser({
      firstName: input.firstName,
      ...(input.lastName ? { lastName: input.lastName } : {}),
      email: input.email,
      passwordHash,
      registrationMethod: 'email_password',
      emailVerifiedAt: null,
      ageConfirmed: true,
      termsConsent: {
        version: policyVersions.termsOfService,
        acceptedAt: consentAcceptedAt
      },
      privacyConsent: {
        version: policyVersions.privacyPolicy,
        acceptedAt: consentAcceptedAt
      }
    });

    return { status: 'created', id: user.id, email: user.email };
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) return { status: 'duplicate' };
    throw error;
  }
}
