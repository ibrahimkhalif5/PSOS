import { google } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import { Types, type HydratedDocument } from 'mongoose';
import {
  GmailOAuthConfigurationError,
  getGmailOAuthConfiguration
} from '../config/env.js';
import { logger } from '../lib/logger.js';
import {
  GmailConnectionModel,
  type GmailConnection, type GmailScope, type GmailConnectionStatus
} from '../models/GmailConnection.js';
import type {
  GmailPreferencesInput,
  GmailSenderSearchInput
} from '../validation/gmailPreferences.js';
import { expandsAccess, gmailScope, hasSelections } from './gmailEligibility.js';
import { decryptGmailToken, encryptGmailToken } from './gmailTokenEncryption.js';
import {
  GoogleOAuthClientRejectedError,
  GoogleOAuthReconnectRequiredError,
  setGoogleOAuthClientCredentials
} from './googleOAuthCredentials.js';

export interface GmailConnectionSummary {
  id: string;
  email: string;
  status: GmailConnectionStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type GmailConnectionOwnerScenario =
  | 'same_user'
  | 'different_user'
  | 'unresolved';

export class GmailConnectionAlreadyLinkedError extends Error {
  constructor(readonly ownerScenario: GmailConnectionOwnerScenario) {
    super('This Google account is already linked to a ParentSOS user.');
    this.name = 'GmailConnectionAlreadyLinkedError';
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}

function toSummary(connection: {
  _id: Types.ObjectId;
  email: string;
  status: GmailConnectionStatus;
  createdAt: Date;
  updatedAt: Date;
}): GmailConnectionSummary {
  return {
    id: connection._id.toString(),
    email: connection.email,
    status: connection.status,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt
  };
}

export async function saveGmailAuthorization(
  userId: string,
  email: string,
  tokens: {
    access_token?: string | null;
    refresh_token?: string | null;
    expiry_date?: number | null;
  }
): Promise<GmailConnectionSummary> {
  if (!Types.ObjectId.isValid(userId) || !tokens.access_token) {
    throw new Error('Gmail authorization result is invalid.');
  }

  const filter = { user: new Types.ObjectId(userId), email };
  const existingWithoutNewRefreshToken = tokens.refresh_token
    ? null
    : await GmailConnectionModel.findOne(filter).select(
        '+encryptedRefreshToken'
      );
  const canRefresh =
    Boolean(tokens.refresh_token) ||
    Boolean(existingWithoutNewRefreshToken?.encryptedRefreshToken);
  const set: {
    encryptedAccessToken: string;
    accessTokenExpiresAt: Date | null;
    status: GmailConnectionStatus;
    encryptedRefreshToken?: string;
  } = {
    encryptedAccessToken: encryptGmailToken(tokens.access_token),
    accessTokenExpiresAt: tokens.expiry_date
      ? new Date(tokens.expiry_date)
      : null,
    status: canRefresh ? 'connected' : 'reconnect_required'
  };
  if (tokens.refresh_token) {
    set.encryptedRefreshToken = encryptGmailToken(tokens.refresh_token);
  }

  const update = {
    $set: set,
    $unset: { monitoringApproval: 1, syncState: 1, reconnectReason: 1 },
    $inc: { monitoringRevision: 1 },
    $setOnInsert: {
      user: new Types.ObjectId(userId),
      email
    }
  };

  const options = {
    returnDocument: 'after' as const,
    upsert: true,
    runValidators: true,
    setDefaultsOnInsert: true
  };
  let connection;
  try {
    connection = await GmailConnectionModel.findOneAndUpdate(
      filter,
      update,
      options
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;

    const existing = await GmailConnectionModel.findOne({ email })
      .select('user')
      .lean();
    const existingOwnerId = existing?.user?.toString();
    if (existingOwnerId !== userId) {
      throw new GmailConnectionAlreadyLinkedError(
        existingOwnerId ? 'different_user' : 'unresolved'
      );
    }

    try {
      connection = await GmailConnectionModel.findOneAndUpdate(
        filter,
        update,
        options
      );
    } catch (retryError) {
      if (isDuplicateKeyError(retryError)) {
        throw new GmailConnectionAlreadyLinkedError('same_user');
      }
      throw retryError;
    }
  }
  if (!connection) throw new Error('Gmail connection could not be saved.');
  return toSummary(connection);
}

export async function listGmailConnections(
  userId: string
): Promise<GmailConnectionSummary[]> {
  if (!Types.ObjectId.isValid(userId)) return [];

  const connections = await GmailConnectionModel.find({
    user: new Types.ObjectId(userId)
  })
    .select('email status createdAt updatedAt')
    .sort({ createdAt: 1 })
    .lean();

  return connections.map((connection) => toSummary(connection));
}

export function isAuthorizationFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    code?: unknown;
    response?: { status?: unknown; data?: { error?: unknown } };
  };
  return (
    value.response?.status === 401 ||
    value.response?.status === 403 ||
    value.code === 401 || value.code === 403 ||
    value.code === 'invalid_grant' ||
    value.response?.data?.error === 'invalid_grant' ||
    error instanceof GoogleOAuthReconnectRequiredError
  );
}

// Interactive label and sender reads keep the connection on a plain permission error.
function needsReconnect(error: unknown): boolean {
  return getProviderErrorDetails(error).status !== 403 && isAuthorizationFailure(error);
}

const rateLimitReasons = [
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'quotaExceeded',
  'RESOURCE_EXHAUSTED',
  'dailyLimitExceeded'
];

export function getProviderErrorDetails(error: unknown): {
  status?: number;
  reasons: string[];
} {
  if (!error || typeof error !== 'object') return { reasons: [] };
  const value = error as {
    code?: unknown;
    response?: {
      status?: unknown;
      data?: {
        error?: unknown;
        errors?: Array<{ reason?: unknown }>;
      };
    };
  };
  const status =
    typeof value.response?.status === 'number'
      ? value.response.status
      : typeof value.code === 'number' ? value.code : undefined;
  const errorBody = value.response?.data?.error;
  const nestedErrors =
    typeof errorBody === 'object' &&
    errorBody !== null &&
    'errors' in errorBody &&
    Array.isArray(errorBody.errors)
      ? errorBody.errors
      : [];
  const reasons = [
    ...(value.response?.data?.errors ?? []),
    ...nestedErrors
  ]
    .map((item) => item.reason)
    .filter((reason): reason is string => typeof reason === 'string');
  if (
    typeof value.code === 'string' &&
    rateLimitReasons.includes(value.code)
  ) {
    reasons.push(value.code);
  }
  if (typeof errorBody === 'object' && errorBody !== null && 'status' in errorBody &&
      errorBody.status === 'RESOURCE_EXHAUSTED') reasons.push(errorBody.status);
  return { status, reasons };
}

export function isRateLimitFailure(error: unknown): boolean {
  const details = getProviderErrorDetails(error);
  return (
    details.status === 429 ||
    details.reasons.some((reason) => rateLimitReasons.includes(reason))
  );
}

function isInvalidPageToken(error: unknown): boolean {
  return getProviderErrorDetails(error).status === 400;
}

function isMissingMessage(error: unknown): boolean {
  return getProviderErrorDetails(error).status === 404;
}

export function decodeMimeEncodedWords(value: string): string {
  const encodings: Record<string, BufferEncoding> = {
    'utf-8': 'utf8',
    utf8: 'utf8',
    'us-ascii': 'ascii',
    'iso-8859-1': 'latin1',
    'windows-1252': 'latin1'
  };
  return value.replace(
    /=\?([^?]+)\?([bq])\?([^?]*)\?=/gi,
    (word, charset: string, encoding: string, content: string) => {
      try {
        const bytes =
          encoding.toLowerCase() === 'b'
            ? Buffer.from(content, 'base64')
            : Buffer.from(
                content
                  .replace(/_/g, ' ')
                  .replace(/=([A-F\d]{2})/gi, (_match, hex: string) =>
                    String.fromCharCode(parseInt(hex, 16))
                  ),
                'binary'
              );
        return bytes.toString(encodings[charset.toLowerCase()] ?? 'utf8');
      } catch {
        return word;
      }
    }
  );
}

export type GmailLabelsResult =
  | { status: 'not-found' }
  | { status: 'reconnect-required' }
  | { status: 'rate-limited' }
  | { status: 'provider-error' }
  | {
      status: 'ok';
      labels: Array<{
        id: string;
        name: string;
        type?: string;
        messagesTotal?: number;
        messagesUnread?: number;
      }>;
    };

function createOAuthClient() {
  const configuration = getGmailOAuthConfiguration();
  return new google.auth.OAuth2(
    configuration.clientId,
    configuration.clientSecret,
    configuration.callbackUrl
  );
}

async function configureGmailOAuthClient(
  userId: string,
  connection: HydratedDocument<GmailConnection>,
  oauthClient: OAuth2Client
): Promise<void> {
  const configuration = getGmailOAuthConfiguration();
  const credentialsFrom = (source: GmailConnection) => ({
    access_token: decryptGmailToken(
      source.encryptedAccessToken,
      configuration.tokenEncryptionKey
    ),
    refresh_token: source.encryptedRefreshToken
      ? decryptGmailToken(
          source.encryptedRefreshToken,
          configuration.tokenEncryptionKey
        )
      : undefined,
    expiry_date: source.accessTokenExpiresAt?.getTime()
  });
  const connectionId = connection._id.toString();

  try {
    await setGoogleOAuthClientCredentials(
      `gmail:${connectionId}`,
      oauthClient,
      credentialsFrom(connection),
      async () => {
        const latest = await GmailConnectionModel.findOne({
          _id: new Types.ObjectId(connectionId),
          user: new Types.ObjectId(userId)
        }).select('+encryptedAccessToken +encryptedRefreshToken');
        if (!latest) throw new Error('Gmail connection no longer exists.');
        if (latest.status === 'reconnect_required') {
          throw new GoogleOAuthReconnectRequiredError('invalid_grant');
        }
        return credentialsFrom(latest);
      },
      async (credentials) => {
        if (!credentials.access_token) {
          throw new Error('Google did not return a refreshed access token.');
        }
        const set: {
          encryptedAccessToken: string;
          accessTokenExpiresAt: Date | null;
          encryptedRefreshToken?: string;
        } = {
          encryptedAccessToken: encryptGmailToken(
            credentials.access_token,
            configuration.tokenEncryptionKey
          ),
          accessTokenExpiresAt: credentials.expiry_date
            ? new Date(credentials.expiry_date)
            : null
        };
        if (credentials.refresh_token) {
          set.encryptedRefreshToken = encryptGmailToken(
            credentials.refresh_token,
            configuration.tokenEncryptionKey
          );
        }
        const result = await GmailConnectionModel.updateOne(
          { _id: connection._id, user: connection.user },
          { $set: set }
        );
        if (result.matchedCount === 0) {
          throw new Error('Gmail connection no longer exists.');
        }
      }
    );
  } catch (error) {
    if (error instanceof GoogleOAuthClientRejectedError) {
      throw new GmailOAuthConfigurationError(
        'Google rejected the configured OAuth client credentials.'
      );
    }
    throw error;
  }
}

export function authenticatedGmailClient(connection: GmailConnection) {
  const oauthClient: OAuth2Client = createOAuthClient();
  oauthClient.setCredentials({
    access_token: decryptGmailToken(connection.encryptedAccessToken),
    refresh_token: connection.encryptedRefreshToken
      ? decryptGmailToken(connection.encryptedRefreshToken)
      : undefined,
    expiry_date: connection.accessTokenExpiresAt?.getTime()
  });
  return { auth: oauthClient, gmail: google.gmail({ version: 'v1', auth: oauthClient }) };
}

export async function getGmailLabels(
  userId: string,
  connectionId: string
): Promise<GmailLabelsResult> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return { status: 'not-found' };
  }

  const connection = await GmailConnectionModel.findOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  }).select('+encryptedAccessToken +encryptedRefreshToken');
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }

  try {
    const oauthClient: OAuth2Client = createOAuthClient();
    await configureGmailOAuthClient(userId, connection, oauthClient);
    const response = await google
      .gmail({ version: 'v1', auth: oauthClient })
      .users.labels.list({ userId: 'me' });
    const labels = (response.data.labels ?? [])
      .filter((label) => label.id && label.name)
      .map((label) => ({
        id: label.id!,
        name: label.name!,
        type: label.type ?? undefined,
        messagesTotal: label.messagesTotal ?? undefined,
        messagesUnread: label.messagesUnread ?? undefined
      }));
    return { status: 'ok', labels };
  } catch (error) {
    if (isRateLimitFailure(error)) {
      return { status: 'rate-limited' };
    }
    if (needsReconnect(error)) {
      await GmailConnectionModel.updateOne(
        { _id: connection._id, user: connection.user },
        { $set: { status: 'reconnect_required' }, $unset: { monitoringApproval: 1, syncState: 1 },
          $inc: { monitoringRevision: 1 } }
      );
      return { status: 'reconnect-required' };
    }
    if (error instanceof GmailOAuthConfigurationError) throw error;
    return { status: 'provider-error' };
  }
}

export interface GmailSender {
  name: string;
  email: string;
}

export type GmailSendersResult =
  | { status: 'not-found' }
  | { status: 'reconnect-required' }
  | { status: 'rate-limited' }
  | { status: 'invalid-page-token' }
  | { status: 'provider-error' }
  | {
      status: 'ok';
      senders: GmailSender[];
      nextPageToken?: string;
    };

function parseSenderHeader(header: string | undefined): GmailSender | null {
  if (!header) return null;

  const decodedHeader = decodeMimeEncodedWords(header);
  const mailbox = /<\s*([^<>]+)\s*>/.exec(decodedHeader);
  const email = (mailbox?.[1] ?? decodedHeader).trim().toLowerCase();
  if (!/^[^\s<>@]+@[^\s<>@.]+(?:\.[^\s<>@.]+)+$/.test(email)) {
    return null;
  }

  const name = mailbox
    ? decodedHeader
        .slice(0, mailbox.index)
        .trim()
        .replace(/^["']|["']$/g, '')
        .trim()
    : '';
  return { name: name || email, email };
}

export async function getGmailSenders(
  userId: string,
  connectionId: string,
  input: GmailSenderSearchInput
): Promise<GmailSendersResult> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return { status: 'not-found' };
  }

  const connection = await GmailConnectionModel.findOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  }).select('+encryptedAccessToken +encryptedRefreshToken');
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }

  try {
    const oauthClient: OAuth2Client = createOAuthClient();
    await configureGmailOAuthClient(userId, connection, oauthClient);
    const gmail = google.gmail({ version: 'v1', auth: oauthClient });
    const response = await gmail.users.messages.list({
      userId: 'me',
      maxResults: input.limit,
      pageToken: input.pageToken
    });
    const messages = response.data.messages ?? [];
    const sendersByEmail = new Map<string, GmailSender>();

    for (let offset = 0; offset < messages.length; offset += 5) {
      const batch = messages.slice(offset, offset + 5);
      const senders = await Promise.all(
        batch.map(async (message): Promise<GmailSender | null> => {
          if (!message.id) return null;
          try {
            const metadata = await gmail.users.messages.get({
              userId: 'me',
              id: message.id,
              format: 'metadata',
              metadataHeaders: ['From']
            });
            const from = metadata.data.payload?.headers?.find(
              (header) => header.name?.toLowerCase() === 'from'
            )?.value;
            return parseSenderHeader(from ?? undefined);
          } catch (error) {
            if (isMissingMessage(error)) return null;
            throw error;
          }
        })
      );

      for (const sender of senders) {
        if (!sender || sendersByEmail.has(sender.email)) continue;
        const search = input.search.toLowerCase();
        if (
          !search ||
          sender.email.includes(search) ||
          sender.name.toLowerCase().includes(search)
        ) {
          sendersByEmail.set(sender.email, sender);
        }
      }
    }

    return {
      status: 'ok',
      senders: [...sendersByEmail.values()],
      nextPageToken: response.data.nextPageToken ?? undefined
    };
  } catch (error) {
    if (isRateLimitFailure(error)) return { status: 'rate-limited' };
    if (input.pageToken && isInvalidPageToken(error)) {
      return { status: 'invalid-page-token' };
    }
    if (needsReconnect(error)) {
      await GmailConnectionModel.updateOne(
        { _id: connection._id, user: connection.user },
        { $set: { status: 'reconnect_required' }, $unset: { monitoringApproval: 1, syncState: 1 },
          $inc: { monitoringRevision: 1 } }
      );
      return { status: 'reconnect-required' };
    }
    if (error instanceof GmailOAuthConfigurationError) throw error;
    return { status: 'provider-error' };
  }
}

export interface GmailPreferences extends GmailScope {
  connectionStatus: GmailConnectionStatus;
  revision: number;
}

export type LabelCheckFailure = 'not-found' | 'reconnect-required' | 'rate-limited' |
  'invalid-labels' | 'provider-error';

export async function verifyGmailLabels(
  userId: string, connectionId: string, ids: string[]
): Promise<LabelCheckFailure | null> {
  const result = await getGmailLabels(userId, connectionId);
  if (result.status !== 'ok') return result.status;
  const available = new Set(result.labels.map(label => label.id));
  return ids.every(id => available.has(id)) ? null : 'invalid-labels';
}

export function ownedGmailFilter(userId: string, connectionId: string) {
  if (!Types.ObjectId.isValid(userId) || !Types.ObjectId.isValid(connectionId)) return null;
  return { _id: new Types.ObjectId(connectionId), user: new Types.ObjectId(userId) };
}

// An absent revision on pre-KAN-83 records is revision zero.
export function matchRevision(revision: number) {
  return revision === 0 ? { $in: [0, null] } : revision;
}

const preferenceFields =
  'status senderEmails labelIds blockedSenderEmails blockedLabelIds monitoringRevision';

function toPreferences(connection: GmailConnection): GmailPreferences {
  return {
    ...gmailScope(connection), connectionStatus: connection.status,
    revision: connection.monitoringRevision ?? 0
  };
}

export async function getGmailPreferences(userId: string, connectionId: string) {
  const filter = ownedGmailFilter(userId, connectionId);
  if (!filter) return { status: 'not-found' } as const;
  const connection = await GmailConnectionModel.findOne(filter).select(preferenceFields).lean().exec();
  if (!connection) return { status: 'not-found' } as const;
  return { status: 'ok', preferences: toPreferences(connection) } as const;
}

export type GmailPreferencesResult =
  | { status: LabelCheckFailure | 'conflict' | 'stale' }
  | { status: 'ok'; preferences: GmailPreferences };

export async function updateGmailPreferences(
  userId: string, connectionId: string, input: GmailPreferencesInput
): Promise<GmailPreferencesResult> {
  const filter = ownedGmailFilter(userId, connectionId);
  if (!filter) return { status: 'not-found' };
  const connection = await GmailConnectionModel.findOne(filter).select(preferenceFields);
  if (!connection) return { status: 'not-found' };

  const previous = gmailScope(connection);
  // Omitted block lists from legacy clients retain their current values.
  const next = { ...previous, ...input };
  if (next.blockedSenderEmails.some(email => next.senderEmails.includes(email)) ||
      next.blockedLabelIds.some(id => next.labelIds.includes(id))) return { status: 'conflict' };

  // A repeated save must not hide previously discovered Sources or reset a live cursor.
  if (hasSelections(previous) && !expandsAccess(previous, next) && !expandsAccess(next, previous)) {
    return { status: 'ok', preferences: toPreferences(connection) };
  }

  const newLabels = [...next.labelIds, ...next.blockedLabelIds].filter(id =>
    !previous.labelIds.includes(id) && !previous.blockedLabelIds.includes(id));
  if (newLabels.length) {
    const failure = await verifyGmailLabels(userId, connectionId, newLabels);
    if (failure) return { status: failure };
  }

  const invalidate = !hasSelections(next) || expandsAccess(previous, next);
  const updated = await GmailConnectionModel.findOneAndUpdate(
    { ...filter, monitoringRevision: matchRevision(connection.monitoringRevision ?? 0) },
    {
      $set: next, $inc: { monitoringRevision: 1 },
      $unset: invalidate ? { monitoringApproval: 1, syncState: 1 } : {
        'syncState.cursor': 1, 'syncState.lease': 1, 'syncState.counts': 1,
        'syncState.hasMore': 1, 'syncState.lastFailure': 1, 'syncState.trigger': 1,
        'syncState.paused': 1, 'syncState.nextRunAt': 1
      }
    },
    { returnDocument: 'after' as const, runValidators: true, projection: preferenceFields }
  );
  if (!updated) return { status: 'stale' };
  return { status: 'ok', preferences: toPreferences(updated) };
}

export { matchesGmailMonitoringPreferences } from './gmailEligibility.js';

export async function disconnectGmailConnection(
  userId: string,
  connectionId: string
): Promise<boolean> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return false;
  }

  const connection = await GmailConnectionModel.findOneAndDelete({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  }).select('+encryptedAccessToken +encryptedRefreshToken');
  if (!connection) return false;

  let revocationFailed = false;
  try {
    const oauthClient = createOAuthClient();
    const token = connection.encryptedRefreshToken
      ? decryptGmailToken(connection.encryptedRefreshToken)
      : decryptGmailToken(connection.encryptedAccessToken);
    await oauthClient.revokeToken(token);
  } catch {
    revocationFailed = true;
  }

  if (revocationFailed) {
    logger.warn('Google authorization revocation failed during disconnect');
  }
  return true;
}
