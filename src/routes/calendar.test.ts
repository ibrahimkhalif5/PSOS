import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  authenticateUserMock,
  createCalendarAuthorizationUrlMock,
  completeCalendarAuthorizationMock,
  listCalendarConnectionsMock,
  getAvailableCalendarsMock,
  getSelectedCalendarIdsMock,
  updateSelectedCalendarIdsMock,
  getUpcomingCalendarEventsMock,
  disconnectCalendarConnectionMock,
  createGmailAuthorizationUrlMock,
  completeGmailAuthorizationMock
} = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  createCalendarAuthorizationUrlMock: vi.fn(),
  completeCalendarAuthorizationMock: vi.fn(),
  listCalendarConnectionsMock: vi.fn(),
  getAvailableCalendarsMock: vi.fn(),
  getSelectedCalendarIdsMock: vi.fn(),
  updateSelectedCalendarIdsMock: vi.fn(),
  getUpcomingCalendarEventsMock: vi.fn(),
  disconnectCalendarConnectionMock: vi.fn(),
  createGmailAuthorizationUrlMock: vi.fn(),
  completeGmailAuthorizationMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/calendarOAuth.js', () => ({
  createCalendarAuthorizationUrl: createCalendarAuthorizationUrlMock,
  completeCalendarAuthorization: completeCalendarAuthorizationMock
}));

vi.mock('../services/calendarConnections.js', () => ({
  listCalendarConnections: listCalendarConnectionsMock,
  getAvailableCalendars: getAvailableCalendarsMock,
  getSelectedCalendarIds: getSelectedCalendarIdsMock,
  updateSelectedCalendarIds: updateSelectedCalendarIdsMock,
  getUpcomingCalendarEvents: getUpcomingCalendarEventsMock,
  disconnectCalendarConnection: disconnectCalendarConnectionMock
}));

vi.mock('../services/gmailOAuth.js', () => ({
  createGmailAuthorizationUrl: createGmailAuthorizationUrlMock,
  completeGmailAuthorization: completeGmailAuthorizationMock
}));

vi.mock('../services/gmailConnections.js', () => ({
  listGmailConnections: vi.fn(),
  getGmailLabels: vi.fn(),
  disconnectGmailConnection: vi.fn()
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
  email: 'maya@example.com',
  status: 'connected',
  selectedCalendarIds: ['primary']
};
const calendars = [
  { id: 'primary', summary: 'Family', primary: true }
];
const events = [
  {
    id: 'event-1',
    summary: 'School meeting',
    start: { dateTime: '2026-11-27T15:00:00Z' },
    end: { dateTime: '2026-11-27T15:30:00Z' }
  }
];

async function authenticatedClient() {
  authenticateUserMock.mockResolvedValue({
    status: 'authenticated',
    user
  });
  const client = request.agent(app);
  const login = await client
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: 'valid-password' });
  expect(login.status).toBe(200);
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  createCalendarAuthorizationUrlMock.mockImplementation(
    (state: string) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`
  );
  createGmailAuthorizationUrlMock.mockImplementation(
    (state: string) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${state}`
  );
  completeCalendarAuthorizationMock.mockResolvedValue(connection);
  completeGmailAuthorizationMock.mockResolvedValue({
    id: 'gmail-connection',
    email: user.email,
    status: 'connected'
  });
  listCalendarConnectionsMock.mockResolvedValue([connection]);
  getAvailableCalendarsMock.mockResolvedValue({
    status: 'ok',
    value: calendars
  });
  getSelectedCalendarIdsMock.mockResolvedValue({
    status: 'ok',
    value: ['primary']
  });
  updateSelectedCalendarIdsMock.mockResolvedValue({
    status: 'ok',
    value: ['primary']
  });
  getUpcomingCalendarEventsMock.mockResolvedValue({
    status: 'ok',
    value: { events }
  });
  disconnectCalendarConnectionMock.mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('Google Calendar routes', () => {
  it('requires a ParentSOS session for Calendar authorization and API access', async () => {
    const authorize = await request(app).get(
      '/api/integrations/calendar/authorize'
    );
    const connections = await request(app).get(
      '/api/integrations/calendar/connections'
    );
    const calendarEvents = await request(app)
      .get(
        `/api/integrations/calendar/connections/${connection.id}/events`
      )
      .query({ calendarId: 'primary' });

    expect(authorize.status).toBe(401);
    expect(connections.status).toBe(401);
    expect(calendarEvents.status).toBe(401);
    expect(getUpcomingCalendarEventsMock).not.toHaveBeenCalled();
    expect(createCalendarAuthorizationUrlMock).not.toHaveBeenCalled();
  });

  it('keeps Calendar and Gmail authorization states independent in one session', async () => {
    const client = await authenticatedClient();

    const gmailStart = await client.get(
      '/api/integrations/gmail/authorize'
    );
    const calendarStart = await client.get(
      '/api/integrations/calendar/authorize'
    );
    const gmailState = new URL(gmailStart.headers.location).searchParams.get(
      'state'
    );
    const calendarState = new URL(
      calendarStart.headers.location
    ).searchParams.get('state');

    expect(calendarStart.status).toBe(302);
    expect(gmailState).not.toBe(calendarState);
    expect(calendarState).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const calendarCallback = await client
      .get('/api/integrations/calendar/callback')
      .query({ state: calendarState, code: 'calendar-code' });
    const gmailCallback = await client
      .get('/api/integrations/gmail/callback')
      .query({ state: gmailState, code: 'gmail-code' });

    expect(calendarCallback.status).toBe(200);
    expect(calendarCallback.body).toEqual({ data: { connection } });
    expect(gmailCallback.status).toBe(200);
    expect(completeCalendarAuthorizationMock).toHaveBeenCalledWith(
      user.id,
      'calendar-code'
    );
    expect(completeGmailAuthorizationMock).toHaveBeenCalledWith(
      user.id,
      'gmail-code'
    );

    const replay = await client
      .get('/api/integrations/calendar/callback')
      .query({ state: calendarState, code: 'calendar-code' });
    expect(replay.status).toBe(400);
    expect(replay.body.error.code).toBe('INVALID_OAUTH_STATE');
    expect(completeCalendarAuthorizationMock).toHaveBeenCalledTimes(1);
  });

  it('rejects expired Calendar OAuth state', async () => {
    const client = await authenticatedClient();
    const now = 2_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const start = await client.get('/api/integrations/calendar/authorize');
    const state = new URL(start.headers.location).searchParams.get('state');
    vi.spyOn(Date, 'now').mockReturnValue(now + 10 * 60 * 1_000);

    const response = await client
      .get('/api/integrations/calendar/callback')
      .query({ state, code: 'calendar-code' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_OAUTH_STATE');
    expect(completeCalendarAuthorizationMock).not.toHaveBeenCalled();
  });

  it('logs only a safe callback stage in development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    completeCalendarAuthorizationMock.mockRejectedValue(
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
      '/api/integrations/calendar/authorize'
    );
    const state = new URL(authorization.headers.location).searchParams.get(
      'state'
    );

    const callback = await client
      .get('/api/integrations/calendar/callback')
      .query({ state, code: 'private-calendar-authorization-code' });

    expect(callback.status).toBe(502);
    expect(callback.body.error.code).toBe('CALENDAR_OAUTH_FAILED');
    expect(JSON.stringify(error.mock.calls)).toContain('"stage":"token_exchange"');
    expect(JSON.stringify(error.mock.calls)).toContain('redirect_uri_mismatch');
    expect(JSON.stringify(error.mock.calls)).not.toContain(
      'private-calendar-authorization-code'
    );
    expect(JSON.stringify(error.mock.calls)).not.toContain(state);
    expect(JSON.stringify(error.mock.calls)).not.toContain('private value');
  });

  it('rejects callback state from a different session and does not log query values', async () => {
    const client = await authenticatedClient();
    const start = await client.get('/api/integrations/calendar/authorize');
    const state = new URL(start.headers.location).searchParams.get('state');
    const anotherClient = await authenticatedClient();
    const info = vi.spyOn(logger, 'info');

    const response = await anotherClient
      .get('/api/integrations/calendar/callback')
      .query({ state, code: 'private-calendar-code' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_OAUTH_STATE');
    expect(completeCalendarAuthorizationMock).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
  });

  it('returns connections, available calendars, and selected calendar IDs', async () => {
    const client = await authenticatedClient();

    const connections = await client.get(
      '/api/integrations/calendar/connections'
    );
    const available = await client.get(
      `/api/integrations/calendar/connections/${connection.id}/calendars`
    );
    const selected = await client.get(
      `/api/integrations/calendar/connections/${connection.id}/selected-calendars`
    );

    expect(connections.status).toBe(200);
    expect(connections.body.data.connections).toEqual([connection]);
    expect(available.status).toBe(200);
    expect(available.body.data.calendars).toEqual(calendars);
    expect(selected.status).toBe(200);
    expect(selected.body.data.calendarIds).toEqual(['primary']);
  });

  it('validates and stores a selected calendar with an authorized origin', async () => {
    const client = await authenticatedClient();
    const response = await client
      .put(
        `/api/integrations/calendar/connections/${connection.id}/selected-calendars`
      )
      .set('Origin', 'http://localhost:3000')
      .send({ calendarIds: ['primary'] });

    expect(response.status).toBe(200);
    expect(response.body.data.calendarIds).toEqual(['primary']);
    expect(updateSelectedCalendarIdsMock).toHaveBeenCalledWith(
      user.id,
      connection.id,
      ['primary']
    );

    const invalid = await client
      .put(
        `/api/integrations/calendar/connections/${connection.id}/selected-calendars`
      )
      .set('Origin', 'http://localhost:3000')
      .send({ calendarIds: ['primary'], userId: 'untrusted' });
    expect(invalid.status).toBe(400);
  });

  it('returns the default upcoming event page for a selected calendar', async () => {
    const client = await authenticatedClient();
    const response = await client
      .get(`/api/integrations/calendar/connections/${connection.id}/events`)
      .query({ calendarId: 'primary' });

    expect(response.status).toBe(200);
    expect(response.body.data.events).toEqual(events);
    expect(response.body.data).not.toHaveProperty('nextPageToken');
    expect(getUpcomingCalendarEventsMock).toHaveBeenCalledWith(
      user.id,
      connection.id,
      'primary',
      { maxResults: 10, timeMin: expect.any(String) }
    );
  });

  it('returns a continuation token and passes page size and date filters to the service', async () => {
    const client = await authenticatedClient();
    getUpcomingCalendarEventsMock.mockResolvedValue({
      status: 'ok',
      value: { events, nextPageToken: 'next-page-token' }
    });
    const timeMin = '2026-12-01T00:00:00Z';
    const timeMax = '2027-01-01T00:00:00Z';
    const response = await client
      .get(`/api/integrations/calendar/connections/${connection.id}/events`)
      .query({
        calendarId: 'primary',
        maxResults: '25',
        pageToken: 'previous-page-token',
        timeMin,
        timeMax
      });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      events,
      nextPageToken: 'next-page-token'
    });
    expect(getUpcomingCalendarEventsMock).toHaveBeenCalledWith(
      user.id,
      connection.id,
      'primary',
      {
        maxResults: 25,
        pageToken: 'previous-page-token',
        timeMin,
        timeMax
      }
    );
  });

  it('rejects invalid page sizes and date ranges before calling Google', async () => {
    const client = await authenticatedClient();
    const invalidLimit = await client
      .get(`/api/integrations/calendar/connections/${connection.id}/events`)
      .query({ calendarId: 'primary', maxResults: '101' });
    expect(invalidLimit.status).toBe(400);
    expect(invalidLimit.body.error.code).toBe('CALENDAR_EVENTS_INVALID');

    const invalidRange = await client
      .get(`/api/integrations/calendar/connections/${connection.id}/events`)
      .query({
        calendarId: 'primary',
        timeMin: '2027-01-01T00:00:00Z',
        timeMax: '2026-12-01T00:00:00Z'
      });
    expect(invalidRange.status).toBe(400);
    expect(getUpcomingCalendarEventsMock).not.toHaveBeenCalled();
  });

  it('returns an invalid continuation token error when Google rejects a token', async () => {
    const client = await authenticatedClient();
    getUpcomingCalendarEventsMock.mockResolvedValue({
      status: 'invalid-page-token'
    });

    const response = await client
      .get(`/api/integrations/calendar/connections/${connection.id}/events`)
      .query({ calendarId: 'primary', pageToken: 'stale-token' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('CALENDAR_PAGE_TOKEN_INVALID');
  });

  it('returns reconnect and ownership errors without exposing other accounts', async () => {
    const client = await authenticatedClient();
    getAvailableCalendarsMock.mockResolvedValue({
      status: 'reconnect-required'
    });
    const reconnect = await client.get(
      `/api/integrations/calendar/connections/${connection.id}/calendars`
    );
    expect(reconnect.status).toBe(409);
    expect(reconnect.body.error.code).toBe('CALENDAR_RECONNECT_REQUIRED');

    getAvailableCalendarsMock.mockResolvedValue({ status: 'not-found' });
    const inaccessible = await client.get(
      '/api/integrations/calendar/connections/65f1a4b2c3d4e5f678901237/calendars'
    );
    expect(inaccessible.status).toBe(404);
    expect(inaccessible.body.error.code).toBe('CALENDAR_CONNECTION_NOT_FOUND');
  });

  it('disconnects only Calendar and rejects cross-origin state changes', async () => {
    const client = await authenticatedClient();
    const blocked = await client
      .delete(`/api/integrations/calendar/connections/${connection.id}`)
      .set('Origin', 'https://attacker.example');
    expect(blocked.status).toBe(403);
    expect(disconnectCalendarConnectionMock).not.toHaveBeenCalled();

    const disconnected = await client
      .delete(`/api/integrations/calendar/connections/${connection.id}`)
      .set('Origin', 'http://localhost:3000');
    expect(disconnected.status).toBe(204);
    expect(disconnectCalendarConnectionMock).toHaveBeenCalledWith(
      user.id,
      connection.id
    );
  });
});
