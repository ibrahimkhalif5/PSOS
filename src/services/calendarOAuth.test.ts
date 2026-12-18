import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  generateAuthUrlMock,
  getTokenMock,
  setCredentialsMock,
  userInfoGetMock,
  saveAuthorizationMock
} = vi.hoisted(() => ({
  generateAuthUrlMock: vi.fn(),
  getTokenMock: vi.fn(),
  setCredentialsMock: vi.fn(),
  userInfoGetMock: vi.fn(),
  saveAuthorizationMock: vi.fn()
}));

vi.mock('../config/env.js', () => ({
  CalendarOAuthConfigurationError: class CalendarOAuthConfigurationError extends Error {},
  getCalendarOAuthConfiguration: () => ({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    callbackUrl: 'http://localhost:4000/api/integrations/calendar/callback',
    tokenEncryptionKey: Buffer.alloc(32, 7)
  })
}));

vi.mock('./calendarConnections.js', () => ({
  saveCalendarAuthorization: saveAuthorizationMock
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        generateAuthUrl = generateAuthUrlMock;
        getToken = getTokenMock;
        setCredentials = setCredentialsMock;
      }
    },
    oauth2: () => ({ userinfo: { get: userInfoGetMock } })
  }
}));

import {
  calendarEventsWriteScope,
  calendarEventsReadonlyScope,
  calendarListReadonlyScope,
  completeCalendarAuthorization,
  createCalendarAuthorizationUrl,
  createCalendarWriteAuthorizationUrl,
  userEmailScope
} from './calendarOAuth.js';

beforeEach(() => {
  vi.clearAllMocks();
  generateAuthUrlMock.mockReturnValue('https://accounts.google.test/calendar');
  getTokenMock.mockResolvedValue({
    tokens: {
      access_token: 'calendar-access',
      refresh_token: 'calendar-refresh',
      scope: [
        calendarListReadonlyScope,
        calendarEventsReadonlyScope,
        userEmailScope
      ].join(' ')
    }
  });
  userInfoGetMock.mockResolvedValue({
    data: { email: 'Parent.Example@gmail.com', verified_email: true }
  });
  saveAuthorizationMock.mockResolvedValue({
    id: '65f1a4b2c3d4e5f678901236',
    email: 'parent.example@gmail.com',
    selectedCalendarIds: [],
    status: 'connected'
  });
});

describe('Google Calendar OAuth provider flow', () => {
  it('requests only Calendar read scopes and the account email identity scope', () => {
    const url = createCalendarAuthorizationUrl('calendar-state');

    expect(url).toBe('https://accounts.google.test/calendar');
    expect(generateAuthUrlMock).toHaveBeenCalledWith({
      access_type: 'offline',
      include_granted_scopes: true,
      prompt: 'consent select_account',
      scope: [
        calendarListReadonlyScope,
        calendarEventsReadonlyScope,
        userEmailScope
      ],
      state: 'calendar-state'
    });
  });

  it('requests Calendar write scope incrementally with explicit consent', () => {
    createCalendarWriteAuthorizationUrl('calendar-write-state');

    expect(generateAuthUrlMock).toHaveBeenCalledWith({
      access_type: 'offline',
      include_granted_scopes: true,
      prompt: 'consent',
      scope: [calendarEventsWriteScope],
      state: 'calendar-write-state'
    });
  });

  it('validates granted scopes, identifies the Google account, and saves only Calendar credentials', async () => {
    const result = await completeCalendarAuthorization(
      '65f1a4b2c3d4e5f678901234',
      'calendar-authorization-code'
    );

    expect(getTokenMock).toHaveBeenCalledWith('calendar-authorization-code');
    expect(setCredentialsMock).toHaveBeenCalledWith(
      expect.objectContaining({ access_token: 'calendar-access' })
    );
    expect(userInfoGetMock).toHaveBeenCalledTimes(1);
    expect(saveAuthorizationMock).toHaveBeenCalledWith(
      '65f1a4b2c3d4e5f678901234',
      'parent.example@gmail.com',
      expect.objectContaining({
        access_token: 'calendar-access',
        refresh_token: 'calendar-refresh'
      }),
      {}
    );
    expect(result).not.toHaveProperty('refresh_token');
    expect(JSON.stringify(result)).not.toContain('calendar-refresh');
  });

  it('persists write authorization only when Google returns the write scope', async () => {
    const grantedScopes = [
      calendarListReadonlyScope,
      calendarEventsReadonlyScope,
      userEmailScope,
      calendarEventsWriteScope
    ].join(' ');
    getTokenMock.mockResolvedValue({
      tokens: {
        access_token: 'calendar-access',
        scope: grantedScopes
      }
    });

    await completeCalendarAuthorization(
      '65f1a4b2c3d4e5f678901234',
      'calendar-authorization-code',
      { expectedConnectionId: '65f1a4b2c3d4e5f678901236' }
    );

    expect(saveAuthorizationMock).toHaveBeenCalledWith(
      '65f1a4b2c3d4e5f678901234',
      'parent.example@gmail.com',
      expect.objectContaining({ scope: grantedScopes }),
      { expectedConnectionId: '65f1a4b2c3d4e5f678901236' }
    );
  });

  it('does not save credentials when incremental write permission is missing', async () => {
    await expect(
      completeCalendarAuthorization(
        '65f1a4b2c3d4e5f678901234',
        'calendar-authorization-code',
        { expectedConnectionId: '65f1a4b2c3d4e5f678901236' }
      )
    ).rejects.toMatchObject({
      name: 'OAuthCallbackFailure',
      stage: 'scope_validation',
      message: 'Google did not grant the Calendar event write scope.'
    });
    expect(saveAuthorizationMock).not.toHaveBeenCalled();
  });

  it('rejects missing read scopes or an unverified account email', async () => {
    getTokenMock.mockResolvedValue({
      tokens: { access_token: 'calendar-access', scope: userEmailScope }
    });
    await expect(
      completeCalendarAuthorization(
        '65f1a4b2c3d4e5f678901234',
        'calendar-authorization-code'
      )
    ).rejects.toThrow('Google did not grant the required Calendar read scopes.');

    getTokenMock.mockResolvedValue({
      tokens: {
        access_token: 'calendar-access',
        scope: [
          calendarListReadonlyScope,
          calendarEventsReadonlyScope,
          userEmailScope
        ].join(' ')
      }
    });
    userInfoGetMock.mockResolvedValue({
      data: { email: 'parent@example.com', verified_email: false }
    });
    await expect(
      completeCalendarAuthorization(
        '65f1a4b2c3d4e5f678901234',
        'calendar-authorization-code'
      )
    ).rejects.toThrow('Google did not return a verified account email.');
    expect(saveAuthorizationMock).not.toHaveBeenCalled();
  });

  it('classifies token exchange failures without retaining provider error text', async () => {
    getTokenMock.mockRejectedValue({
      message: 'authorization code and secret response',
      response: {
        status: 400,
        data: {
          error: 'redirect_uri_mismatch',
          error_description: 'private value'
        }
      }
    });

    const failure = await completeCalendarAuthorization(
      '65f1a4b2c3d4e5f678901234',
      'calendar-authorization-code'
    ).catch((error: unknown) => error);

    expect(failure).toMatchObject({
      name: 'OAuthCallbackFailure',
      stage: 'token_exchange',
      message: 'Google OAuth callback processing failed.',
      diagnostic: {
        httpStatus: 400,
        providerError: 'redirect_uri_mismatch'
      }
    });
    expect(JSON.stringify(failure)).not.toContain('private value');
    expect(JSON.stringify(failure)).not.toContain(
      'authorization code and secret response'
    );
  });
});
