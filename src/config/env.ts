import dotenv from 'dotenv';
import { mongo } from 'mongoose';

dotenv.config();

const defaultMongoDbUri = 'mongodb://127.0.0.1:27017/parentsos_dev';

export function getMongoDBUri(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? 'development'
): string {
  const uri = environment.MONGODB_URI?.trim();
  if (!uri) {
    if (nodeEnvironment === 'production') {
      throw new Error('MONGODB_URI must be configured in production.');
    }
    return defaultMongoDbUri;
  }

  if (nodeEnvironment === 'production') {
    let hosts: readonly { host?: string }[];
    try {
      hosts = new mongo.MongoClient(uri).options.hosts;
    } catch {
      throw new Error('MONGODB_URI must be a valid MongoDB connection URL.');
    }

    const localHosts = new Set(['localhost', '127.0.0.1', '::1']);
    if (hosts.some(({ host }) => !host || localHosts.has(host))) {
      throw new Error(
        'MONGODB_URI must use a non-local MongoDB host in production.'
      );
    }
  }

  return uri;
}

const nodeEnvironment = process.env.NODE_ENV ?? 'development';

export const config = {
  PORT: Number(process.env.PORT ?? 4000),
  NODE_ENV: nodeEnvironment,
  MONGODB_URI: getMongoDBUri(process.env, nodeEnvironment)
};

export const isProduction = config.NODE_ENV === 'production';

export function getSessionSecret(
  environment: NodeJS.ProcessEnv = process.env
): string {
  const secret = environment.SESSION_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes.');
  }
  return secret;
}

export function getAuthorizedFrontendOrigin(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): string {
  const configuredOrigin =
    environment.FRONTEND_ORIGIN?.trim() ??
    (nodeEnvironment === 'production' ? '' : 'http://localhost:3000');

  if (!configuredOrigin) {
    throw new Error('FRONTEND_ORIGIN must be configured in production.');
  }

  let frontendUrl: URL;
  try {
    frontendUrl = new URL(configuredOrigin);
  } catch {
    throw new Error('FRONTEND_ORIGIN must be a valid origin.');
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    frontendUrl.hostname
  );
  const isSecureOrigin =
    frontendUrl.protocol === 'https:' ||
    (nodeEnvironment !== 'production' &&
      frontendUrl.protocol === 'http:' &&
      localHost);

  if (
    !isSecureOrigin ||
    frontendUrl.username ||
    frontendUrl.password ||
    frontendUrl.pathname !== '/' ||
    frontendUrl.search ||
    frontendUrl.hash
  ) {
    throw new Error('FRONTEND_ORIGIN must be a safe HTTPS origin.');
  }

  return frontendUrl.origin;
}

export interface ConsentPolicyVersions {
  termsOfService: string;
  privacyPolicy: string;
}

export interface EmailDeliveryConfiguration {
  apiKey: string;
  from: string;
  frontendVerificationUrl: string;
}

export interface PasswordResetEmailConfiguration {
  apiKey: string;
  from: string;
  frontendPasswordResetUrl: string;
}

export interface HouseholdInvitationEmailConfiguration {
  apiKey: string;
  from: string;
  frontendInvitationUrl: string;
}

const resendEmailAddressPattern =
  /^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;

export function getResendFromAddress(
  environment: NodeJS.ProcessEnv = process.env
): string {
  const sender = environment.RESEND_FROM_EMAIL?.trim();
  if (!sender) {
    throw new Error(
      'RESEND_FROM_EMAIL must be configured for Resend email delivery.'
    );
  }

  const plainAddress = sender;
  if (resendEmailAddressPattern.test(plainAddress)) {
    return `ParentSOS <${plainAddress}>`;
  }

  const formattedSender = /^([^<>]+?)\s*<([^<>]+)>$/.exec(sender);
  if (formattedSender) {
    const displayName = formattedSender[1].trim();
    const address = formattedSender[2].trim();
    if (
      displayName &&
      !/[\r\n]/.test(displayName) &&
      resendEmailAddressPattern.test(address)
    ) {
      return `${displayName} <${address}>`;
    }
  }

  throw new Error(
    'RESEND_FROM_EMAIL must be a valid email address or a formatted sender such as ParentSOS <notifications@example.com>.'
  );
}

export function validateResendSenderConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): void {
  if (
    nodeEnvironment === 'production' ||
    Boolean(environment.RESEND_API_KEY?.trim())
  ) {
    getResendFromAddress(environment);
  }
}

export interface GmailOAuthConfiguration {
  clientId: string;
  clientSecret: string;
  callbackUrl: string;
  tokenEncryptionKey: Buffer;
}

export type CalendarOAuthConfiguration = GmailOAuthConfiguration;

export class GoogleOAuthConfigurationError extends Error {}
export {
  GoogleOAuthConfigurationError as CalendarOAuthConfigurationError,
  GoogleOAuthConfigurationError as GmailOAuthConfigurationError
};

export function getGoogleOAuthTokenEncryptionKey(
  environment: NodeJS.ProcessEnv = process.env
): Buffer {
  const rawEncryptionKey = environment.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim();
  if (!rawEncryptionKey || !/^[A-Za-z0-9_-]{43}$/.test(rawEncryptionKey)) {
    throw new GoogleOAuthConfigurationError(
      'GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.'
    );
  }

  const tokenEncryptionKey = Buffer.from(rawEncryptionKey, 'base64url');
  if (
    tokenEncryptionKey.length !== 32 ||
    tokenEncryptionKey.toString('base64url') !== rawEncryptionKey
  ) {
    throw new GoogleOAuthConfigurationError(
      'GOOGLE_TOKEN_ENCRYPTION_KEY must be a base64url-encoded 32-byte key.'
    );
  }
  return tokenEncryptionKey;
}

export function getGoogleIdentityClientId(
  environment: NodeJS.ProcessEnv = process.env
): string {
  const clientId = environment.GOOGLE_OAUTH_CLIENT_ID?.trim();
  if (!clientId) {
    throw new GoogleOAuthConfigurationError(
      'GOOGLE_OAUTH_CLIENT_ID must be configured.'
    );
  }
  return clientId;
}

function getOAuthCallbackUrl(
  callbackUrl: string | undefined,
  settingName: string,
  nodeEnvironment: string
): string {
  if (!callbackUrl) {
    throw new GoogleOAuthConfigurationError(
      `${settingName} must be configured.`
    );
  }

  let callback: URL;
  try {
    callback = new URL(callbackUrl);
  } catch {
    throw new GoogleOAuthConfigurationError(
      `${settingName} must be a valid URL.`
    );
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    callback.hostname
  );
  const secureCallback =
    callback.protocol === 'https:' ||
    (nodeEnvironment !== 'production' &&
      callback.protocol === 'http:' &&
      localHost);

  if (
    !secureCallback ||
    callback.username ||
    callback.password ||
    callback.search ||
    callback.hash
  ) {
    throw new GoogleOAuthConfigurationError(
      `${settingName} must be a safe HTTPS URL.`
    );
  }
  return callbackUrl;
}

export function getGmailOAuthConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): GmailOAuthConfiguration {
  const clientId = environment.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = environment.GOOGLE_OAUTH_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new GoogleOAuthConfigurationError(
      'Google OAuth client credentials are incomplete.'
    );
  }

  const callbackUrl = getOAuthCallbackUrl(
    environment.GOOGLE_OAUTH_CALLBACK_URL?.trim(),
    'GOOGLE_OAUTH_CALLBACK_URL',
    nodeEnvironment
  );
  const tokenEncryptionKey = getGoogleOAuthTokenEncryptionKey(environment);
  return { clientId, clientSecret, callbackUrl, tokenEncryptionKey };
}

export function getCalendarOAuthConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): CalendarOAuthConfiguration {
  return getGmailOAuthConfiguration(
    {
      ...environment,
      GOOGLE_OAUTH_CALLBACK_URL:
        environment.GOOGLE_CALENDAR_OAUTH_CALLBACK_URL?.trim()
    },
    nodeEnvironment
  );
}

export function getEmailDeliveryConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): EmailDeliveryConfiguration {
  const apiKey = environment.RESEND_API_KEY?.trim();
  const from = getResendFromAddress(environment);
  const frontendVerificationUrl = environment.FRONTEND_VERIFICATION_URL?.trim();

  if (!apiKey || !frontendVerificationUrl) {
    throw new Error('Email delivery configuration is incomplete.');
  }

  let frontendUrl: URL;
  try {
    frontendUrl = new URL(frontendVerificationUrl);
  } catch {
    throw new Error('FRONTEND_VERIFICATION_URL must be a valid URL.');
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    frontendUrl.hostname
  );
  const isSecureUrl =
    frontendUrl.protocol === 'https:' ||
    (nodeEnvironment !== 'production' &&
      frontendUrl.protocol === 'http:' &&
      localHost);

  if (
    !isSecureUrl ||
    frontendUrl.username ||
    frontendUrl.password ||
    frontendUrl.hash
  ) {
    throw new Error('FRONTEND_VERIFICATION_URL must be a safe HTTPS URL.');
  }

  return { apiKey, from, frontendVerificationUrl };
}

export function getPasswordResetEmailConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): PasswordResetEmailConfiguration {
  const apiKey = environment.RESEND_API_KEY?.trim();
  const from = getResendFromAddress(environment);
  const frontendPasswordResetUrl =
    environment.FRONTEND_PASSWORD_RESET_URL?.trim();

  if (!apiKey || !frontendPasswordResetUrl) {
    throw new Error('Password reset email configuration is incomplete.');
  }

  let frontendUrl: URL;
  try {
    frontendUrl = new URL(frontendPasswordResetUrl);
  } catch {
    throw new Error('FRONTEND_PASSWORD_RESET_URL must be a valid URL.');
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    frontendUrl.hostname
  );
  const isSecureUrl =
    frontendUrl.protocol === 'https:' ||
    (nodeEnvironment !== 'production' &&
      frontendUrl.protocol === 'http:' &&
      localHost);

  if (
    !isSecureUrl ||
    frontendUrl.username ||
    frontendUrl.password ||
    frontendUrl.hash
  ) {
    throw new Error(
      'FRONTEND_PASSWORD_RESET_URL must be a safe HTTPS URL.'
    );
  }

  return { apiKey, from, frontendPasswordResetUrl };
}

export function getPasswordResetTokenLifetimeMs(
  environment: NodeJS.ProcessEnv = process.env
): number {
  const rawLifetimeSeconds =
    environment.PASSWORD_RESET_TOKEN_TTL_SECONDS?.trim() ?? '1800';
  if (!/^\d+$/.test(rawLifetimeSeconds)) {
    throw new Error(
      'PASSWORD_RESET_TOKEN_TTL_SECONDS must be a positive whole number.'
    );
  }

  const lifetimeSeconds = Number(rawLifetimeSeconds);
  const lifetimeMs = lifetimeSeconds * 1_000;
  const maximumDateMs = 8_640_000_000_000_000;
  if (!Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds <= 0) {
    throw new RangeError(
      'PASSWORD_RESET_TOKEN_TTL_SECONDS must be a positive whole number.'
    );
  }
  if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs > maximumDateMs) {
    throw new RangeError(
      'PASSWORD_RESET_TOKEN_TTL_SECONDS is outside the supported range.'
    );
  }
  return lifetimeMs;
}

export function getHouseholdInvitationEmailConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): HouseholdInvitationEmailConfiguration {
  const apiKey = environment.RESEND_API_KEY?.trim();
  const from = getResendFromAddress(environment);
  const frontendInvitationUrl = environment.FRONTEND_INVITATION_URL?.trim();

  if (!apiKey || !frontendInvitationUrl) {
    throw new Error('Household invitation email configuration is incomplete.');
  }

  let frontendUrl: URL;
  try {
    frontendUrl = new URL(frontendInvitationUrl);
  } catch {
    throw new Error('FRONTEND_INVITATION_URL must be a valid URL.');
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(
    frontendUrl.hostname
  );
  const isSecureUrl =
    frontendUrl.protocol === 'https:' ||
    (nodeEnvironment !== 'production' &&
      frontendUrl.protocol === 'http:' &&
      localHost);

  if (
    !isSecureUrl ||
    frontendUrl.username ||
    frontendUrl.password ||
    frontendUrl.search ||
    frontendUrl.hash
  ) {
    throw new Error('FRONTEND_INVITATION_URL must be a safe HTTPS URL.');
  }

  return { apiKey, from, frontendInvitationUrl };
}

const syntheticPolicyVersion = /^(?:dev(?:elopment)?|test|synthetic)(?:[-_.]|$)/i;

export function getConsentPolicyVersions(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = process.env.NODE_ENV ?? config.NODE_ENV
): ConsentPolicyVersions | undefined {
  const termsOfService = environment.TERMS_OF_SERVICE_VERSION?.trim();
  const privacyPolicy = environment.PRIVACY_POLICY_VERSION?.trim();

  if (!termsOfService || !privacyPolicy) return undefined;
  if (
    nodeEnvironment === 'production' &&
    [termsOfService, privacyPolicy].some((version) => syntheticPolicyVersion.test(version))
  ) {
    return undefined;
  }

  return { termsOfService, privacyPolicy };
}

export function getEmailVerificationTokenLifetimeMs(
  environment: NodeJS.ProcessEnv = process.env
): number {
  const rawLifetimeSeconds = environment.EMAIL_VERIFICATION_TOKEN_TTL_SECONDS?.trim();
  if (!rawLifetimeSeconds) {
    throw new Error('EMAIL_VERIFICATION_TOKEN_TTL_SECONDS must be configured.');
  }
  if (!/^\d+$/.test(rawLifetimeSeconds)) {
    throw new Error('EMAIL_VERIFICATION_TOKEN_TTL_SECONDS must be a positive whole number.');
  }

  const lifetimeSeconds = Number(rawLifetimeSeconds);
  const lifetimeMs = lifetimeSeconds * 1_000;
  const maximumDateMs = 8_640_000_000_000_000;

  if (!Number.isSafeInteger(lifetimeSeconds) || lifetimeSeconds <= 0) {
    throw new RangeError(
      'EMAIL_VERIFICATION_TOKEN_TTL_SECONDS must be a positive whole number.'
    );
  }
  if (!Number.isSafeInteger(lifetimeMs) || lifetimeMs > maximumDateMs) {
    throw new RangeError('EMAIL_VERIFICATION_TOKEN_TTL_SECONDS is outside the supported range.');
  }

  return lifetimeMs;
}
