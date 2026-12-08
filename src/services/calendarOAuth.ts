import { google } from 'googleapis';
import type { Credentials } from 'google-auth-library';
import {
  CalendarOAuthConfigurationError,
  getCalendarOAuthConfiguration
} from '../config/env.js';
import { saveCalendarAuthorization } from './calendarConnections.js';
import { OAuthCallbackFailure } from './oauthCallbackFailure.js';

export const calendarListReadonlyScope =
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly';
export const calendarEventsReadonlyScope =
  'https://www.googleapis.com/auth/calendar.events.readonly';
export const userEmailScope = 'https://www.googleapis.com/auth/userinfo.email';

function createOAuthClient() {
  const configuration = getCalendarOAuthConfiguration();
  return new google.auth.OAuth2(
    configuration.clientId,
    configuration.clientSecret,
    configuration.callbackUrl
  );
}

export function createCalendarAuthorizationUrl(state: string): string {
  return createOAuthClient().generateAuthUrl({
    access_type: 'offline',
    include_granted_scopes: true,
    prompt: 'consent select_account',
    scope: [
      calendarListReadonlyScope,
      calendarEventsReadonlyScope,
      userEmailScope
    ],
    state
  });
}

export async function completeCalendarAuthorization(
  userId: string,
  code: string
) {
  const oauthClient = createOAuthClient();
  let tokens: Credentials;
  try {
    ({ tokens } = await oauthClient.getToken(code));
  } catch (error) {
    throw new OAuthCallbackFailure(
      'token_exchange',
      'Google OAuth callback processing failed.',
      error
    );
  }
  if (!tokens.access_token) {
    throw new OAuthCallbackFailure(
      'token_validation',
      'Google OAuth did not return an access token.'
    );
  }

  const grantedScopes = tokens.scope?.split(/\s+/) ?? [];
  if (
    ![
      calendarListReadonlyScope,
      calendarEventsReadonlyScope,
      userEmailScope
    ].every((scope) => grantedScopes.includes(scope))
  ) {
    throw new OAuthCallbackFailure(
      'token_validation',
      'Google did not grant the required Calendar read scopes.'
    );
  }

  oauthClient.setCredentials(tokens);
  let email: string | undefined;
  let emailVerified: boolean | null | undefined;
  try {
    const profile = await google
      .oauth2({ version: 'v2', auth: oauthClient })
      .userinfo.get();
    email = profile.data.email?.trim().toLowerCase();
    emailVerified = profile.data.verified_email;
  } catch {
    throw new OAuthCallbackFailure('profile_lookup');
  }
  if (!email || emailVerified === false) {
    throw new OAuthCallbackFailure(
      'profile_lookup',
      'Google did not return a verified account email.'
    );
  }

  try {
    return await saveCalendarAuthorization(userId, email, tokens);
  } catch (error) {
    if (error instanceof CalendarOAuthConfigurationError) throw error;
    throw new OAuthCallbackFailure('credential_persistence');
  }
}
