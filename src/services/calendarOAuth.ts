import { google } from 'googleapis';
import { getCalendarOAuthConfiguration } from '../config/env.js';
import { saveCalendarAuthorization } from './calendarConnections.js';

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
  const { tokens } = await oauthClient.getToken(code);
  if (!tokens.access_token) {
    throw new Error('Google OAuth did not return an access token.');
  }

  const grantedScopes = tokens.scope?.split(/\s+/) ?? [];
  if (
    ![
      calendarListReadonlyScope,
      calendarEventsReadonlyScope,
      userEmailScope
    ].every((scope) => grantedScopes.includes(scope))
  ) {
    throw new Error('Google did not grant the required Calendar read scopes.');
  }

  oauthClient.setCredentials(tokens);
  const profile = await google
    .oauth2({ version: 'v2', auth: oauthClient })
    .userinfo.get();
  const email = profile.data.email?.trim().toLowerCase();
  if (!email || profile.data.verified_email === false) {
    throw new Error('Google did not return a verified account email.');
  }

  return saveCalendarAuthorization(userId, email, tokens);
}
