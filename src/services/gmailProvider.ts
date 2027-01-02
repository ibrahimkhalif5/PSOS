import type { Credentials } from 'google-auth-library';
import { GmailConnectionModel, type GmailConnection } from '../models/GmailConnection.js';
import { authenticatedGmailClient } from './gmailConnections.js';
import { DiscoveryFailure, providerRead } from './gmailDiscovery.js';
import { encryptGmailToken } from './gmailTokenEncryption.js';

// Force any imminent refresh before searching. Serialize only new token material and never upsert.
export async function prepareGmailMessages(
  connection: GmailConnection, guard: () => Record<string, unknown>, signal: AbortSignal, durationMs: number
) {
  let client;
  try {
    client = authenticatedGmailClient(connection);
  } catch {
    // Missing configuration or unreadable credentials must not trigger a provider retry loop.
    throw new DiscoveryFailure('configuration');
  }
  const { auth, gmail } = client;
  auth.transporter.interceptors.request.add({
    resolved: async options => ({ ...options, signal, retry: false, retryConfig: undefined })
  });
  auth.eagerRefreshThresholdMillis = durationMs + 5000;
  const expiry = connection.accessTokenExpiresAt?.getTime();
  if (!connection.encryptedRefreshToken) {
    auth.eagerRefreshThresholdMillis = 1;
    if (expiry !== undefined && expiry <= Date.now()) throw new DiscoveryFailure('reconnect_required');
  } else if (expiry !== undefined && expiry <= Date.now() + auth.eagerRefreshThresholdMillis) {
    let tokens: Credentials = {};
    auth.on('tokens', value => { tokens = { ...value }; });
    await providerRead(signal, () => auth.getAccessToken(), 'refresh');
    if (!tokens.access_token) throw new DiscoveryFailure('provider_unavailable');
    const updated = await GmailConnectionModel.updateOne({
      ...guard(), encryptedAccessToken: connection.encryptedAccessToken
    }, { $set: {
      encryptedAccessToken: encryptGmailToken(tokens.access_token),
      accessTokenExpiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      ...(tokens.refresh_token && { encryptedRefreshToken: encryptGmailToken(tokens.refresh_token) })
    } }, { timestamps: false });
    if (!updated.matchedCount) throw new DiscoveryFailure('changed');
  }
  return gmail.users.messages;
}
