import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  authenticateUserMock,
  getAuthenticatedUserProfileMock,
  createAuthorizationUrlMock,
  completeAuthorizationMock,
  listConnectionsMock,
  getLabelsMock,
  getSendersMock,
  getPreferencesMock,
  updatePreferencesMock,
  disconnectConnectionMock
} = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  getAuthenticatedUserProfileMock: vi.fn(),
  createAuthorizationUrlMock: vi.fn(),
  completeAuthorizationMock: vi.fn(),
  listConnectionsMock: vi.fn(),
  getLabelsMock: vi.fn(),
  getSendersMock: vi.fn(),
  getPreferencesMock: vi.fn(),
  updatePreferencesMock: vi.fn(),
  disconnectConnectionMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: getAuthenticatedUserProfileMock
}));

vi.mock('../services/gmailOAuth.js', () => ({
  createGmailAuthorizationUrl: createAuthorizationUrlMock,
  completeGmailAuthorization: completeAuthorizationMock
}));

vi.mock('../services/gmailConnections.js', () => ({
  listGmailConnections: listConnectionsMock,
  getGmailLabels: getLabelsMock,
  getGmailSenders: getSendersMock,
  getGmailPreferences: getPreferencesMock,
  updateGmailPreferences: updatePreferencesMock,
  disconnectGmailConnection: disconnectConnectionMock
}));

import { app } from '../app.js';
import { logger } from '../lib/logger.js';
import { OAuthCallbackFailure } from '../services/oauthCallbackFailure.js';

const user = {
  id: '65f1a4b2c3d4e5f678901234',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.com',
  emailVerified: true
};
const connection = {
  id: '65f1a4b2c3d4e5f678901236',
  email: 'parent@gmail.com',
  status: 'connected',
  createdAt: '2026-12-04T12:00:00.000Z',
  updatedAt: '2026-12-04T12:00:00.000Z'
};

async function authenticatedClient() {
  authenticateUserMock.mockResolvedValue({
    status: 'authenticated',
    user
  });
  const client = request.agent(app);
  const response = await client
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: 'valid-password' });
  expect(response.status).toBe(200);
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  createAuthorizationUrlMock.mockImplementation(
    (state: string) => `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`
  );
  completeAuthorizationMock.mockResolvedValue(connection);
  listConnectionsMock.mockResolvedValue([connection]);
  getLabelsMock.mockResolvedValue({
    status: 'ok',
    labels: [{ id: 'INBOX', name: 'Inbox', type: 'system' }]
  });
  getSendersMock.mockResolvedValue({
    status: 'ok',
    senders: [{ name: 'School Office', email: 'office@school.example' }]
  });
  getPreferencesMock.mockResolvedValue({
    status: 'ok',
    preferences: {
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX'],
      connectionStatus: 'connected'
    }
  });
  updatePreferencesMock.mockResolvedValue({
    status: 'ok',
    preferences: {
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX'],
      connectionStatus: 'connected'
    }
  });
  disconnectConnectionMock.mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('Gmail OAuth routes', () => {
  it('requires an authenticated session to start authorization', async () => {
    const response = await request(app).get(
      '/api/integrations/gmail/authorize'
    );

    expect(response.status).toBe(401);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('"code":"UNAUTHENTICATED"');
    expect(createAuthorizationUrlMock).not.toHaveBeenCalled();
  });

  it('does not log OAuth callback query parameters', async () => {
    const info = vi.spyOn(logger, 'info');

    await request(app)
      .get('/api/integrations/gmail/callback')
      .query({ code: 'authorization-code-secret', state: 'state-secret' });

    expect(info).not.toHaveBeenCalled();
  });

  it('starts a browser authorization with an unpredictable session-bound state', async () => {
    const client = await authenticatedClient();
    const response = await client.get('/api/integrations/gmail/authorize');

    expect(response.status).toBe(302);
    expect(response.headers['cross-origin-opener-policy']).toBe('unsafe-none');
    expect(response.headers.location).toContain(
      'https://accounts.google.com/o/oauth2/v2/auth'
    );
    const state = new URL(response.headers.location).searchParams.get('state');
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createAuthorizationUrlMock).toHaveBeenCalledWith(state);
  });

  it('processes the callback once and returns the centralized popup completion page', async () => {
    const client = await authenticatedClient();
    const popupId = '123e4567-e89b-42d3-a456-426614174000';
    const authorization = await client.get(
      `/api/integrations/gmail/authorize?popupId=${popupId}`
    );
    const state = new URL(authorization.headers.location).searchParams.get(
      'state'
    );
    const callback = await client
      .get('/api/integrations/gmail/callback')
      .query({ state, code: 'authorization-code-secret' });

    expect(callback.status).toBe(200);
    expect(callback.headers['content-type']).toContain('text/html');
    expect(callback.headers['cross-origin-opener-policy']).toBe('unsafe-none');
    expect(callback.text).toContain('parentsos:oauth-callback');
    expect(callback.text).toContain(`"flowId":"${popupId}"`);
    expect(callback.text).toContain('"provider":"gmail"');
    expect(callback.text).toContain('"status":"success"');
    expect(callback.text).toContain('postMessage(result, targetOrigin)');
    expect(callback.text).toContain('"http://localhost:3000"');
    expect(callback.text).not.toContain('postMessage(result, "*")');
    expect(callback.text).toContain('window.location.replace(popupBridgeUrl)');
    expect(callback.text).toContain(`/oauth/popup-complete?flowId=${popupId}`);
    expect(callback.text).not.toContain('authorization-code-secret');
    expect(callback.text).not.toContain('accessToken');
    expect(callback.text).not.toContain('refreshToken');
    expect(completeAuthorizationMock).toHaveBeenCalledWith(
      user.id,
      'authorization-code-secret'
    );

    const replay = await client
      .get('/api/integrations/gmail/callback')
      .query({ state, code: 'authorization-code-secret' });
    expect(replay.status).toBe(400);
    expect(replay.headers['content-type']).toContain('text/html');
    expect(replay.text).toContain('"code":"INVALID_OAUTH_STATE"');
    expect(completeAuthorizationMock).toHaveBeenCalledTimes(1);
  });

  it('communicates provider cancellation without returning JSON or provider details', async () => {
    const client = await authenticatedClient();
    const popupId = '123e4567-e89b-42d3-a456-426614174001';
    const authorization = await client.get(
      `/api/integrations/gmail/authorize?popupId=${popupId}`
    );
    const state = new URL(authorization.headers.location).searchParams.get('state');
    const callback = await client
      .get('/api/integrations/gmail/callback')
      .query({ state, error: 'access_denied' });

    expect(callback.status).toBe(400);
    expect(callback.headers['content-type']).toContain('text/html');
    expect(callback.text).toContain('"status":"failure"');
    expect(callback.text).toContain('"code":"GMAIL_AUTHORIZATION_CANCELLED"');
    expect(callback.text).toContain(`"flowId":"${popupId}"`);
    expect(callback.text).not.toContain('access_denied');
  });

  it('logs only a safe callback stage in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    completeAuthorizationMock.mockRejectedValue(
      new OAuthCallbackFailure(
        'token_exchange',
        'Google OAuth callback processing failed.',
        {
          response: {
            status: 400,
            data: {
              error: 'redirect_uri_mismatch',
              error_description: 'private value'
            }
          }
        }
      )
    );
    const error = vi.spyOn(logger, 'error');
    const client = await authenticatedClient();
    const authorization = await client.get(
      '/api/integrations/gmail/authorize'
    );
    const state = new URL(authorization.headers.location).searchParams.get(
      'state'
    );

    const callback = await client
      .get('/api/integrations/gmail/callback')
      .query({ state, code: 'private-authorization-code' });

    expect(callback.status).toBe(503);
    expect(callback.headers['content-type']).toContain('text/html');
    expect(callback.text).toContain('"code":"GMAIL_REDIRECT_URI_MISMATCH"');
    expect(JSON.stringify(error.mock.calls)).toContain('"stage":"token_exchange"');
    expect(JSON.stringify(error.mock.calls)).toContain('redirect_uri_mismatch');
    expect(JSON.stringify(error.mock.calls)).not.toContain(
      'private-authorization-code'
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain(state);
    expect(JSON.stringify(error.mock.calls)).not.toContain('private value');
  });

  it('rejects expired state and state issued to a different browser session', async () => {
    const client = await authenticatedClient();
    const now = 1_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const authorization = await client.get(
      '/api/integrations/gmail/authorize'
    );
    const state = new URL(authorization.headers.location).searchParams.get(
      'state'
    );
    vi.spyOn(Date, 'now').mockReturnValue(now + 10 * 60 * 1_000);

    const expired = await client
      .get('/api/integrations/gmail/callback')
      .query({ state, code: 'authorization-code' });
    expect(expired.status).toBe(400);
    expect(expired.headers['content-type']).toContain('text/html');
    expect(expired.text).toContain('"code":"INVALID_OAUTH_STATE"');

    const anotherClient = await authenticatedClient();
    const crossSession = await anotherClient
      .get('/api/integrations/gmail/callback')
      .query({ state, code: 'authorization-code' });
    expect(crossSession.status).toBe(400);
    expect(crossSession.headers['content-type']).toContain('text/html');
    expect(crossSession.text).toContain('"code":"INVALID_OAUTH_STATE"');
    expect(completeAuthorizationMock).not.toHaveBeenCalled();
  });

  it('returns connection metadata, labels, and safe ownership errors', async () => {
    const client = await authenticatedClient();

    const list = await client.get('/api/integrations/gmail/connections');
    expect(list.status).toBe(200);
    expect(list.body).toEqual({ data: { connections: [connection] } });

    const labels = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/labels`
    );
    expect(labels.status).toBe(200);
    expect(labels.body.data.labels).toEqual([
      { id: 'INBOX', name: 'Inbox', type: 'system' }
    ]);

    getLabelsMock.mockResolvedValueOnce({ status: 'not-found' });
    const inaccessible = await client.get(
      '/api/integrations/gmail/connections/65f1a4b2c3d4e5f678901237/labels'
    );
    expect(inaccessible.status).toBe(404);
    expect(inaccessible.body.error.code).toBe('GMAIL_CONNECTION_NOT_FOUND');
  });

  it('searches senders and filters labels by name for the authenticated connection', async () => {
    const client = await authenticatedClient();

    const senders = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/senders?search=school&limit=10`
    );
    expect(senders.status).toBe(200);
    expect(senders.body.data.senders).toEqual([
      { name: 'School Office', email: 'office@school.example' }
    ]);
    expect(getSendersMock).toHaveBeenCalledWith(
      user.id,
      connection.id,
      { search: 'school', limit: 10, pageToken: undefined }
    );

    getLabelsMock.mockResolvedValueOnce({
      status: 'ok',
      labels: [
        { id: 'INBOX', name: 'School Notices' },
        { id: 'STARRED', name: 'Starred' }
      ]
    });
    const labels = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/labels?search=school`
    );
    expect(labels.status).toBe(200);
    expect(labels.body.data.labels).toEqual([
      { id: 'INBOX', name: 'School Notices' }
    ]);
  });

  it('does not log sender-search query terms that may contain email addresses', async () => {
    const client = await authenticatedClient();
    const info = vi.spyOn(logger, 'info');

    await client.get(
      `/api/integrations/gmail/connections/${connection.id}/senders?search=private%40school.example`
    );

    expect(info).not.toHaveBeenCalled();
  });

  it('loads, saves, updates, and clears Gmail preferences using session ownership', async () => {
    const client = await authenticatedClient();

    const existing = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/preferences`
    );
    expect(existing.status).toBe(200);
    expect(existing.body.data.preferences).toEqual({
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX'],
      connectionStatus: 'connected'
    });
    expect(getPreferencesMock).toHaveBeenCalledWith(user.id, connection.id);

    const updated = await client
      .put(`/api/integrations/gmail/connections/${connection.id}/preferences`)
      .set('Origin', 'http://localhost:3000')
      .send({
        senderEmails: ['updates@daycare.example'],
        labelIds: ['STARRED']
      });
    expect(updated.status).toBe(200);
    expect(updatePreferencesMock).toHaveBeenCalledWith(user.id, connection.id, {
      senderEmails: ['updates@daycare.example'],
      labelIds: ['STARRED']
    });

    const cleared = await client
      .put(`/api/integrations/gmail/connections/${connection.id}/preferences`)
      .set('Origin', 'http://localhost:3000')
      .send({ senderEmails: [], labelIds: [] });
    expect(cleared.status).toBe(200);
    expect(updatePreferencesMock).toHaveBeenLastCalledWith(user.id, connection.id, {
      senderEmails: [],
      labelIds: []
    });
  });

  it('validates preference input and returns reconnect/rate-limit states', async () => {
    const client = await authenticatedClient();

    const invalid = await client
      .put(`/api/integrations/gmail/connections/${connection.id}/preferences`)
      .set('Origin', 'http://localhost:3000')
      .send({ senderEmails: ['bad-address'], labelIds: [] });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(updatePreferencesMock).not.toHaveBeenCalled();

    getSendersMock.mockResolvedValueOnce({ status: 'reconnect-required' });
    const reconnect = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/senders`
    );
    expect(reconnect.status).toBe(409);
    expect(reconnect.body.error.code).toBe('GMAIL_RECONNECT_REQUIRED');

    getSendersMock.mockResolvedValueOnce({ status: 'rate-limited' });
    const rateLimited = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/senders`
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.body.error.code).toBe('GMAIL_RATE_LIMITED');
  });

  it('requires a session for sender search and preferences', async () => {
    const senderResponse = await request(app).get(
      `/api/integrations/gmail/connections/${connection.id}/senders`
    );
    const preferencesResponse = await request(app).get(
      `/api/integrations/gmail/connections/${connection.id}/preferences`
    );
    const updateResponse = await request(app)
      .put(`/api/integrations/gmail/connections/${connection.id}/preferences`)
      .set('Origin', 'http://localhost:3000')
      .send({ senderEmails: [], labelIds: [] });
    expect(senderResponse.status).toBe(401);
    expect(preferencesResponse.status).toBe(401);
    expect(updateResponse.status).toBe(401);
    expect(getSendersMock).not.toHaveBeenCalled();
    expect(getPreferencesMock).not.toHaveBeenCalled();
    expect(updatePreferencesMock).not.toHaveBeenCalled();
  });

  it('returns reconnect-required and disconnects local connections', async () => {
    const client = await authenticatedClient();
    getLabelsMock.mockResolvedValue({ status: 'reconnect-required' });

    const labels = await client.get(
      `/api/integrations/gmail/connections/${connection.id}/labels`
    );
    expect(labels.status).toBe(409);
    expect(labels.body.error.code).toBe('GMAIL_RECONNECT_REQUIRED');

    const disconnected = await client.delete(
      `/api/integrations/gmail/connections/${connection.id}`
    ).set('Origin', 'http://localhost:3000');
    expect(disconnected.status).toBe(204);
    expect(disconnectConnectionMock).toHaveBeenCalledWith(
      user.id,
      connection.id
    );
  });

  it('rejects a cross-origin disconnect request', async () => {
    const client = await authenticatedClient();
    const response = await client
      .delete(`/api/integrations/gmail/connections/${connection.id}`)
      .set('Origin', 'https://attacker.example');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(disconnectConnectionMock).not.toHaveBeenCalled();
  });
});
