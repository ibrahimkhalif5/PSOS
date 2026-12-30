import { describe, expect, it, vi } from 'vitest';
import type { Credentials, OAuth2Client } from 'google-auth-library';
import {
  GoogleOAuthClientRejectedError,
  GoogleOAuthReconnectRequiredError,
  setGoogleOAuthClientCredentials
} from './googleOAuthCredentials.js';

function fakeClient(
  refreshed: Credentials | Error = {
    access_token: 'fresh-access',
    refresh_token: 'stored-refresh',
    expiry_date: Date.now() + 60 * 60 * 1_000
  }
) {
  const setCredentials = vi.fn();
  const refreshAccessToken = vi.fn(async () => {
    if (refreshed instanceof Error) throw refreshed;
    return { credentials: refreshed };
  });
  return {
    setCredentials,
    refreshAccessToken,
    client: { setCredentials, refreshAccessToken } as unknown as OAuth2Client
  };
}

const expiredCredentials: Credentials = {
  access_token: 'expired-access',
  refresh_token: 'stored-refresh',
  expiry_date: Date.now() - 1
};

describe('shared Google OAuth credential refresh', () => {
  it('refreshes expiring credentials and awaits encrypted-store persistence', async () => {
    const client = fakeClient();
    const persistCredentials = vi.fn().mockResolvedValue(undefined);

    await setGoogleOAuthClientCredentials(
      'calendar:test-refresh-persistence',
      client.client,
      expiredCredentials,
      async () => expiredCredentials,
      persistCredentials
    );

    expect(client.refreshAccessToken).toHaveBeenCalledOnce();
    expect(persistCredentials).toHaveBeenCalledWith(
      expect.objectContaining({
        access_token: 'fresh-access',
        refresh_token: 'stored-refresh'
      })
    );
    expect(client.setCredentials).toHaveBeenLastCalledWith(
      expect.objectContaining({ access_token: 'fresh-access' })
    );
  });

  it('coalesces concurrent refreshes for one connection', async () => {
    let finishRefresh!: (value: { credentials: Credentials }) => void;
    const refreshResult = new Promise<{ credentials: Credentials }>((resolve) => {
      finishRefresh = resolve;
    });
    const clientA = fakeClient();
    const clientB = fakeClient();
    clientA.refreshAccessToken.mockReturnValue(refreshResult);
    const loadCredentials = vi.fn(async () => expiredCredentials);
    const persistCredentials = vi.fn().mockResolvedValue(undefined);

    const first = setGoogleOAuthClientCredentials(
      'calendar:test-concurrent-refresh',
      clientA.client,
      expiredCredentials,
      loadCredentials,
      persistCredentials
    );
    const second = setGoogleOAuthClientCredentials(
      'calendar:test-concurrent-refresh',
      clientB.client,
      expiredCredentials,
      loadCredentials,
      persistCredentials
    );

    finishRefresh({
      credentials: {
        access_token: 'shared-fresh-access',
        refresh_token: 'stored-refresh',
        expiry_date: Date.now() + 60 * 60 * 1_000
      }
    });
    await Promise.all([first, second]);

    expect(clientA.refreshAccessToken).toHaveBeenCalledOnce();
    expect(clientB.refreshAccessToken).not.toHaveBeenCalled();
    expect(persistCredentials).toHaveBeenCalledOnce();
    expect(clientB.setCredentials).toHaveBeenLastCalledWith(
      expect.objectContaining({ access_token: 'shared-fresh-access' })
    );
  });

  it('uses credentials another request refreshed while this request waited', async () => {
    const client = fakeClient();
    const loadCredentials = vi
      .fn<() => Promise<Credentials>>()
      .mockResolvedValueOnce({
        access_token: 'already-refreshed',
        refresh_token: 'stored-refresh',
        expiry_date: Date.now() + 60 * 60 * 1_000
      });
    const persistCredentials = vi.fn().mockResolvedValue(undefined);

    await setGoogleOAuthClientCredentials(
      'calendar:test-fresh-db-read',
      client.client,
      expiredCredentials,
      loadCredentials,
      persistCredentials
    );

    expect(client.refreshAccessToken).not.toHaveBeenCalled();
    expect(persistCredentials).not.toHaveBeenCalled();
    expect(client.setCredentials).toHaveBeenLastCalledWith(
      expect.objectContaining({ access_token: 'already-refreshed' })
    );
  });

  it('requires reconnection when an expired access token has no refresh token', async () => {
    const client = fakeClient();
    const missingRefresh = { ...expiredCredentials, refresh_token: undefined };

    await expect(
      setGoogleOAuthClientCredentials(
        'calendar:test-missing-refresh',
        client.client,
        missingRefresh,
        async () => missingRefresh,
        vi.fn()
      )
    ).rejects.toBeInstanceOf(GoogleOAuthReconnectRequiredError);
    expect(client.refreshAccessToken).not.toHaveBeenCalled();
  });

  it('distinguishes revoked grants and rejected OAuth client configuration', async () => {
    const revokedClient = fakeClient(
      Object.assign(new Error('invalid_grant'), {
        response: { data: { error: 'invalid_grant' } }
      })
    );
    const rejectedClient = fakeClient(
      Object.assign(new Error('invalid_client'), {
        response: { data: { error: 'invalid_client' } }
      })
    );

    await expect(
      setGoogleOAuthClientCredentials(
        'calendar:test-invalid-grant',
        revokedClient.client,
        expiredCredentials,
        async () => expiredCredentials,
        vi.fn()
      )
    ).rejects.toBeInstanceOf(GoogleOAuthReconnectRequiredError);
    await expect(
      setGoogleOAuthClientCredentials(
        'calendar:test-invalid-client',
        rejectedClient.client,
        expiredCredentials,
        async () => expiredCredentials,
        vi.fn()
      )
    ).rejects.toBeInstanceOf(GoogleOAuthClientRejectedError);
  });

  it('does not persist refreshed credentials if storage fails', async () => {
    const client = fakeClient();

    await expect(
      setGoogleOAuthClientCredentials(
        'calendar:test-persistence-failure',
        client.client,
        expiredCredentials,
        async () => expiredCredentials,
        vi.fn().mockRejectedValue(new Error('database unavailable'))
      )
    ).rejects.toThrow('database unavailable');
  });
});
