import type { Credentials, OAuth2Client } from 'google-auth-library';

const refreshLeewayMs = 5 * 60 * 1_000;
const refreshesInFlight = new Map<string, Promise<Credentials>>();

export class GoogleOAuthReconnectRequiredError extends Error {
  constructor(readonly reason: 'missing_refresh_token' | 'invalid_grant') {
    super('Google authorization must be renewed.');
    this.name = 'GoogleOAuthReconnectRequiredError';
  }
}

export class GoogleOAuthClientRejectedError extends Error {
  constructor() {
    super('Google rejected the configured OAuth client credentials.');
    this.name = 'GoogleOAuthClientRejectedError';
  }
}

function isExpiring(credentials: Credentials): boolean {
  if (credentials.expiry_date == null) {
    return Boolean(credentials.refresh_token);
  }
  return credentials.expiry_date <= Date.now() + refreshLeewayMs;
}

function getOAuthErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const value = error as {
    code?: unknown;
    response?: {
      data?: {
        error?: unknown;
      };
    };
  };
  const responseError = value.response?.data?.error;
  if (typeof responseError === 'string') return responseError;
  return typeof value.code === 'string' ? value.code : undefined;
}

async function refreshCredentials(
  connectionKey: string,
  client: OAuth2Client,
  loadCredentials: () => Promise<Credentials>,
  persistCredentials: (credentials: Credentials) => Promise<void>
): Promise<Credentials> {
  const existingRefresh = refreshesInFlight.get(connectionKey);
  if (existingRefresh) return existingRefresh;

  const refresh = (async () => {
    // Reload under the per-connection lock so requests that started with the
    // same expired database snapshot can use the first request's refresh.
    const current = await loadCredentials();
    if (!isExpiring(current)) return current;
    if (!current.refresh_token) {
      throw new GoogleOAuthReconnectRequiredError('missing_refresh_token');
    }

    client.setCredentials(current);
    try {
      const { credentials } = await client.refreshAccessToken();
      if (!credentials.access_token) {
        throw new Error('Google did not return a refreshed access token.');
      }
      await persistCredentials(credentials);
      return credentials;
    } catch (error) {
      const code = getOAuthErrorCode(error);
      if (code === 'invalid_grant') {
        throw new GoogleOAuthReconnectRequiredError('invalid_grant');
      }
      if (code === 'invalid_client' || code === 'unauthorized_client') {
        throw new GoogleOAuthClientRejectedError();
      }
      throw error;
    }
  })();

  refreshesInFlight.set(connectionKey, refresh);
  try {
    return await refresh;
  } finally {
    if (refreshesInFlight.get(connectionKey) === refresh) {
      refreshesInFlight.delete(connectionKey);
    }
  }
}

export async function setGoogleOAuthClientCredentials(
  connectionKey: string,
  client: OAuth2Client,
  initialCredentials: Credentials,
  loadCredentials: () => Promise<Credentials>,
  persistCredentials: (credentials: Credentials) => Promise<void>
): Promise<void> {
  const credentials = isExpiring(initialCredentials)
    ? await refreshCredentials(
        connectionKey,
        client,
        loadCredentials,
        persistCredentials
      )
    : initialCredentials;
  client.setCredentials(credentials);
}
