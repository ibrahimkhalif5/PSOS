import { google } from 'googleapis';
import { getGmailOAuthConfiguration } from '../config/env.js';
import { saveGmailAuthorization } from './gmailConnections.js';

export const gmailReadonlyScope =
  'https://www.googleapis.com/auth/gmail.readonly';

function createOAuthClient() {
  const configuration = getGmailOAuthConfiguration();
  return new google.auth.OAuth2(
    configuration.clientId,
    configuration.clientSecret,
    configuration.callbackUrl
  );
}

export function createGmailAuthorizationUrl(state: string): string {
  return createOAuthClient().generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent select_account',
    scope: [gmailReadonlyScope],
    state
  });
}

export async function completeGmailAuthorization(
  userId: string,
  code: string
) {
  const oauthClient = createOAuthClient();
  const { tokens } = await oauthClient.getToken(code);
  if (!tokens.access_token) {
    throw new Error('Google OAuth did not return an access token.');
  }
  if (!tokens.scope?.split(/\s+/).includes(gmailReadonlyScope)) {
    throw new Error('Google did not grant the required Gmail read-only scope.');
  }

  oauthClient.setCredentials(tokens);
  const gmail = google.gmail({ version: 'v1', auth: oauthClient });
  const profile = await gmail.users.getProfile({ userId: 'me' });
  const email = profile.data.emailAddress?.trim().toLowerCase();
  if (!email) {
    throw new Error('Google did not return the Gmail account address.');
  }

  return saveGmailAuthorization(userId, email, tokens);
}
