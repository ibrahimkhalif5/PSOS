import dotenv from 'dotenv';

dotenv.config();

export const config = {
  PORT: Number(process.env.PORT ?? 4000),
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  MONGODB_URI:
    process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/parentsos_dev'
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

export interface HouseholdInvitationEmailConfiguration {
  apiKey: string;
  from: string;
  frontendInvitationUrl: string;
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
  const from = environment.EMAIL_FROM?.trim();
  const frontendVerificationUrl = environment.FRONTEND_VERIFICATION_URL?.trim();

  if (!apiKey || !from || !frontendVerificationUrl) {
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

  if (!isSecureUrl || frontendUrl.username || frontendUrl.password || frontendUrl.hash) {
    throw new Error('FRONTEND_VERIFICATION_URL must be a safe HTTPS URL.');
  }

  return { apiKey, from, frontendVerificationUrl };
}

export function getHouseholdInvitationEmailConfiguration(
  environment: NodeJS.ProcessEnv = process.env,
  nodeEnvironment = environment.NODE_ENV ?? config.NODE_ENV
): HouseholdInvitationEmailConfiguration {
  const apiKey = environment.RESEND_API_KEY?.trim();
  const from = environment.EMAIL_FROM?.trim();
  const frontendInvitationUrl = environment.FRONTEND_INVITATION_URL?.trim();

  if (!apiKey || !from || !frontendInvitationUrl) {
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
