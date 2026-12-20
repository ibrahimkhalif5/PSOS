export type OAuthCallbackStage =
  | 'token_exchange'
  | 'token_validation'
  | 'scope_validation'
  | 'profile_lookup'
  | 'credential_persistence';

export type OAuthCallbackProvider = 'gmail' | 'calendar';

export interface OAuthCallbackFailureDetails {
  code: string;
  statusCode: number;
}

const safeProviderErrors = new Set([
  'access_denied',
  'invalid_client',
  'invalid_grant',
  'invalid_request',
  'invalid_scope',
  'redirect_uri_mismatch',
  'server_error',
  'temporarily_unavailable',
  'unauthorized_client',
  'unsupported_grant_type'
]);

const safeNetworkErrors = new Set([
  'EAI_AGAIN',
  'ECONNREFUSED',
  'ECONNRESET',
  'ENOTFOUND',
  'ETIMEDOUT'
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

const safePersistenceFields = new Set([
  'email',
  'user',
  'encryptedAccessToken',
  'encryptedRefreshToken',
  'accessTokenExpiresAt',
  'status',
  'senderEmails',
  'labelIds'
]);

function getDiagnosticMetadata(error: unknown): {
  httpStatus?: number;
  providerError?: string;
  persistenceError?: 'duplicate_key' | 'validation';
  persistenceFields?: string[];
  ownershipScenario?: 'same_user' | 'different_user' | 'unresolved';
} {
  if (!isRecord(error)) return {};
  const response = isRecord(error.response) ? error.response : undefined;
  const status =
    response &&
    typeof response.status === 'number' &&
    Number.isInteger(response.status) &&
    response.status >= 100 &&
    response.status <= 599
      ? response.status
      : undefined;
  const data = response && isRecord(response.data) ? response.data : undefined;
  const providerError =
    data &&
    typeof data.error === 'string' &&
    safeProviderErrors.has(data.error)
      ? data.error
      : undefined;
  const networkError =
    typeof error.code === 'string' && safeNetworkErrors.has(error.code)
      ? error.code
      : undefined;
  const ownerScenario =
    error.ownerScenario === 'same_user' ||
    error.ownerScenario === 'different_user' ||
    error.ownerScenario === 'unresolved'
      ? error.ownerScenario
      : undefined;
  const isDuplicate =
    error.code === 11000 ||
    error.name === 'GmailConnectionAlreadyLinkedError';
  const isValidation = error.name === 'ValidationError';
  const fieldsSource = isDuplicate
    ? error.keyPattern
    : isValidation
      ? error.errors
      : undefined;
  const persistenceFields = isRecord(fieldsSource)
    ? Object.keys(fieldsSource)
        .filter((field) => safePersistenceFields.has(field))
        .sort()
    : undefined;

  return {
    ...(status === undefined ? {} : { httpStatus: status }),
    ...(providerError ?? networkError
      ? { providerError: providerError ?? networkError }
      : {}),
    ...(isDuplicate
      ? { persistenceError: 'duplicate_key' as const }
      : isValidation
        ? { persistenceError: 'validation' as const }
        : {}),
    ...(persistenceFields?.length ? { persistenceFields } : {}),
    ...(ownerScenario ? { ownershipScenario: ownerScenario } : {})
  };
}

export class OAuthCallbackFailure extends Error {
  constructor(
    readonly stage: OAuthCallbackStage,
    message = 'Google OAuth callback processing failed.',
    cause?: unknown
  ) {
    super(message);
    this.name = 'OAuthCallbackFailure';
    this.diagnostic = getDiagnosticMetadata(cause);
  }

  readonly diagnostic: ReturnType<typeof getDiagnosticMetadata>;
}

export function getOAuthProviderErrorDetails(
  provider: OAuthCallbackProvider,
  providerError: string
): OAuthCallbackFailureDetails {
  const prefix = provider === 'gmail' ? 'GMAIL' : 'CALENDAR';
  if (providerError === 'access_denied') {
    return { code: `${prefix}_AUTHORIZATION_CANCELLED`, statusCode: 400 };
  }
  if (providerError === 'redirect_uri_mismatch') {
    return { code: `${prefix}_REDIRECT_URI_MISMATCH`, statusCode: 503 };
  }
  if (
    providerError === 'invalid_client' ||
    providerError === 'unauthorized_client'
  ) {
    return { code: `${prefix}_OAUTH_CLIENT_REJECTED`, statusCode: 503 };
  }
  if (providerError === 'invalid_scope') {
    return { code: `${prefix}_SCOPE_CONFIGURATION_INVALID`, statusCode: 503 };
  }
  if (
    providerError === 'server_error' ||
    providerError === 'temporarily_unavailable'
  ) {
    return { code: `${prefix}_PROVIDER_UNAVAILABLE`, statusCode: 502 };
  }
  return { code: `${prefix}_AUTHORIZATION_FAILED`, statusCode: 400 };
}

export function getOAuthCallbackFailureDetails(
  provider: OAuthCallbackProvider,
  error: unknown
): OAuthCallbackFailureDetails {
  const prefix = provider === 'gmail' ? 'GMAIL' : 'CALENDAR';
  if (!(error instanceof OAuthCallbackFailure)) {
    return { code: `${prefix}_OAUTH_FAILED`, statusCode: 502 };
  }

  const providerError = error.diagnostic.providerError;
  if (providerError === 'redirect_uri_mismatch') {
    return { code: `${prefix}_REDIRECT_URI_MISMATCH`, statusCode: 503 };
  }
  if (
    providerError === 'invalid_client' ||
    providerError === 'unauthorized_client'
  ) {
    return { code: `${prefix}_OAUTH_CLIENT_REJECTED`, statusCode: 503 };
  }
  if (providerError === 'invalid_grant') {
    return { code: `${prefix}_AUTHORIZATION_CODE_INVALID`, statusCode: 400 };
  }
  if (
    providerError === 'server_error' ||
    providerError === 'temporarily_unavailable' ||
    ['EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'ETIMEDOUT']
      .includes(providerError || '')
  ) {
    return { code: `${prefix}_PROVIDER_UNAVAILABLE`, statusCode: 502 };
  }
  if (error.stage === 'token_exchange') {
    return { code: `${prefix}_TOKEN_EXCHANGE_FAILED`, statusCode: 502 };
  }
  if (error.stage === 'token_validation') {
    return { code: `${prefix}_TOKEN_VALIDATION_FAILED`, statusCode: 502 };
  }
  if (error.stage === 'scope_validation') {
    return { code: `${prefix}_SCOPE_MISSING`, statusCode: 403 };
  }
  if (error.stage === 'profile_lookup') {
    return { code: `${prefix}_PROFILE_LOOKUP_FAILED`, statusCode: 502 };
  }
  if (
    provider === 'gmail' &&
    error.stage === 'credential_persistence' &&
    error.diagnostic.ownershipScenario === 'different_user'
  ) {
    return { code: 'GMAIL_ACCOUNT_ALREADY_LINKED', statusCode: 409 };
  }
  if (error.stage === 'credential_persistence') {
    return { code: `${prefix}_CONNECTION_SAVE_FAILED`, statusCode: 500 };
  }
  return { code: `${prefix}_OAUTH_FAILED`, statusCode: 502 };
}
