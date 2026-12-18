import { describe, expect, it } from 'vitest';
import {
  CalendarOAuthConfigurationError,
  getCalendarOAuthConfiguration,
  GmailOAuthConfigurationError,
  getGmailOAuthConfiguration,
  getGoogleOAuthTokenEncryptionKey
} from './env.js';

const validEnvironment = {
  GOOGLE_OAUTH_CLIENT_ID: 'client-id',
  GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
  GOOGLE_OAUTH_CALLBACK_URL:
    'http://localhost:4000/api/integrations/gmail/callback',
  GOOGLE_TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64url')
};

describe('Gmail OAuth environment', () => {
  it('validates OAuth credentials, callback URL, and a 32-byte encryption key lazily', () => {
    const configuration = getGmailOAuthConfiguration(
      { ...validEnvironment, NODE_ENV: 'development' },
      'development'
    );

    expect(configuration.clientId).toBe('client-id');
    expect(configuration.clientSecret).toBe('client-secret');
    expect(configuration.callbackUrl).toBe(
      'http://localhost:4000/api/integrations/gmail/callback'
    );
    expect(configuration.tokenEncryptionKey).toEqual(Buffer.alloc(32, 7));
    expect(() =>
      getGmailOAuthConfiguration({ NODE_ENV: 'development' }, 'development')
    ).toThrow(GmailOAuthConfigurationError);
  });

  it('requires HTTPS callback URLs in production', () => {
    expect(() =>
      getGmailOAuthConfiguration(
        { ...validEnvironment, NODE_ENV: 'production' },
        'production'
      )
    ).toThrow(GmailOAuthConfigurationError);
  });

  it('uses the exact production callback URLs supplied by deployment config', () => {
    const gmailCallback =
      'https://api.example.test/api/integrations/gmail/callback';
    const calendarCallback =
      'https://api.example.test/api/integrations/calendar/callback';

    expect(
      getGmailOAuthConfiguration(
        {
          ...validEnvironment,
          NODE_ENV: 'production',
          GOOGLE_OAUTH_CALLBACK_URL: gmailCallback
        },
        'production'
      ).callbackUrl
    ).toBe(gmailCallback);

    expect(
      getCalendarOAuthConfiguration(
        {
          ...validEnvironment,
          NODE_ENV: 'production',
          GOOGLE_CALENDAR_OAUTH_CALLBACK_URL: calendarCallback
        },
        'production'
      ).callbackUrl
    ).toBe(calendarCallback);
  });

  it('uses a separate Calendar callback and shared encryption key', () => {
    const configuration = getCalendarOAuthConfiguration(
      {
        GOOGLE_OAUTH_CLIENT_ID: 'client-id',
        GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
        GOOGLE_CALENDAR_OAUTH_CALLBACK_URL:
          'http://localhost:4000/api/integrations/calendar/callback',
        GOOGLE_TOKEN_ENCRYPTION_KEY: validEnvironment.GOOGLE_TOKEN_ENCRYPTION_KEY,
        NODE_ENV: 'development'
      },
      'development'
    );

    expect(configuration.callbackUrl).toBe(
      'http://localhost:4000/api/integrations/calendar/callback'
    );
    expect(configuration.tokenEncryptionKey).toEqual(Buffer.alloc(32, 7));
    expect(() =>
      getCalendarOAuthConfiguration(
        {
          GOOGLE_OAUTH_CLIENT_ID: 'client-id',
          GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
          GOOGLE_TOKEN_ENCRYPTION_KEY:
            validEnvironment.GOOGLE_TOKEN_ENCRYPTION_KEY
        },
        'development'
      )
    ).toThrow(CalendarOAuthConfigurationError);
  });

  it('can resolve the shared encryption key without either provider callback', () => {
    expect(
      getGoogleOAuthTokenEncryptionKey({
        GOOGLE_TOKEN_ENCRYPTION_KEY:
          validEnvironment.GOOGLE_TOKEN_ENCRYPTION_KEY
      })
    ).toEqual(Buffer.alloc(32, 7));
  });
});
