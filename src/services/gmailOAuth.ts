import { google } from 'googleapis';
import type { Credentials } from 'google-auth-library';
import {
  getGmailOAuthConfiguration,
  GmailOAuthConfigurationError
} from '../config/env.js';
import { saveGmailAuthorization } from './gmailConnections.js';
import { OAuthCallbackFailure } from './oauthCallbackFailure.js';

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
  if (!tokens.scope?.split(/\s+/).includes(gmailReadonlyScope)) {
    throw new OAuthCallbackFailure(
      'token_validation',
      'Google did not grant the required Gmail read-only scope.'
    );
  }

  oauthClient.setCredentials(tokens);
  let email: string | undefined;
  try {
    const gmail = google.gmail({ version: 'v1', auth: oauthClient });
    const profile = await gmail.users.getProfile({ userId: 'me' });
    email = profile.data.emailAddress?.trim().toLowerCase();
  } catch {
    throw new OAuthCallbackFailure('profile_lookup');
  }
  if (!email) {
    throw new OAuthCallbackFailure(
      'profile_lookup',
      'Google did not return the Gmail account address.'
    );
  }

  try {
    return await saveGmailAuthorization(userId, email, tokens);
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) throw error;
    throw new OAuthCallbackFailure(
      'credential_persistence',
      'Google OAuth callback processing failed.',
      error
    );
  }
}
