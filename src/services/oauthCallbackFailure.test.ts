import { describe, expect, it } from 'vitest';
import {
  getOAuthCallbackFailureDetails,
  getOAuthProviderErrorDetails,
  OAuthCallbackFailure
} from './oauthCallbackFailure.js';

describe('OAuth callback failure classification', () => {
  it.each([
    ['redirect URI rejected', 'redirect_uri_mismatch', 'GMAIL_REDIRECT_URI_MISMATCH', 503],
    ['client rejected', 'invalid_client', 'CALENDAR_OAUTH_CLIENT_REJECTED', 503],
    ['authorization code invalid', 'invalid_grant', 'GMAIL_AUTHORIZATION_CODE_INVALID', 400],
    ['Google unavailable', 'temporarily_unavailable', 'CALENDAR_PROVIDER_UNAVAILABLE', 502]
  ])('classifies a safe provider error: %s', (_label, providerError, code, statusCode) => {
    const error = new OAuthCallbackFailure(
      'token_exchange',
      'internal failure',
      { response: { status: 400, data: { error: providerError, error_description: 'private' } } }
    );

    expect(getOAuthCallbackFailureDetails(
      code.startsWith('GMAIL') ? 'gmail' : 'calendar',
      error
    )).toEqual({ code, statusCode });
  });

  it('classifies callback stages without exposing provider messages or tokens', () => {
    const cases: Array<['gmail' | 'calendar', OAuthCallbackFailure, string]> = [
      ['gmail', new OAuthCallbackFailure('token_exchange'), 'GMAIL_TOKEN_EXCHANGE_FAILED'],
      ['calendar', new OAuthCallbackFailure('token_validation'), 'CALENDAR_TOKEN_VALIDATION_FAILED'],
      ['calendar', new OAuthCallbackFailure('scope_validation'), 'CALENDAR_SCOPE_MISSING'],
      ['gmail', new OAuthCallbackFailure('profile_lookup'), 'GMAIL_PROFILE_LOOKUP_FAILED'],
      ['calendar', new OAuthCallbackFailure('credential_persistence'), 'CALENDAR_CONNECTION_SAVE_FAILED']
    ];

    for (const [provider, error, code] of cases) {
      expect(getOAuthCallbackFailureDetails(provider, error).code).toBe(code);
      expect(JSON.stringify(getOAuthCallbackFailureDetails(provider, error)))
        .not.toContain('internal failure');
    }
  });

  it('identifies Gmail accounts already linked to a different ParentSOS account without revealing which one', () => {
    const error = new OAuthCallbackFailure(
      'credential_persistence',
      'private account detail',
      Object.assign(new Error('private owner'), {
        ownerScenario: 'different_user'
      })
    );

    expect(getOAuthCallbackFailureDetails('gmail', error)).toEqual({
      code: 'GMAIL_ACCOUNT_ALREADY_LINKED',
      statusCode: 409
    });
  });

  it('maps provider cancellation separately and keeps unknown errors generic', () => {
    expect(getOAuthProviderErrorDetails('calendar', 'access_denied')).toEqual({
      code: 'CALENDAR_AUTHORIZATION_CANCELLED',
      statusCode: 400
    });
    expect(getOAuthProviderErrorDetails('gmail', 'unexpected_provider_error')).toEqual({
      code: 'GMAIL_AUTHORIZATION_FAILED',
      statusCode: 400
    });
    expect(getOAuthCallbackFailureDetails('calendar', new Error('secret details'))).toEqual({
      code: 'CALENDAR_OAUTH_FAILED',
      statusCode: 502
    });
  });
});
