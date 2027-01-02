import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { GmailPreferencesInput } from '../validation/gmailPreferences.js';
import { Types } from 'mongoose';
import { getGmailMonitoring, updateGmailMonitoring } from './gmailMonitoring.js';
import { monitoringPolicyVersion } from './gmailEligibility.js';
import { resolveHouseholdAccess } from './householdAccess.js';
import {
  decryptGmailToken,
  encryptGmailToken
} from './gmailTokenEncryption.js';

const {
  findOneAndUpdateMock,
  findMock,
  findOneMock,
  updateOneMock,
  findOneAndDeleteMock,
  labelsListMock,
  messagesListMock,
  messagesGetMock,
  revokeTokenMock,
  setCredentialsMock,
  refreshAccessTokenMock
} = vi.hoisted(() => ({
  findOneAndUpdateMock: vi.fn(),
  findMock: vi.fn(),
  findOneMock: vi.fn(),
  updateOneMock: vi.fn(),
  findOneAndDeleteMock: vi.fn(),
  labelsListMock: vi.fn(),
  messagesListMock: vi.fn(),
  messagesGetMock: vi.fn(),
  revokeTokenMock: vi.fn(),
  setCredentialsMock: vi.fn(),
  refreshAccessTokenMock: vi.fn()
}));

vi.mock('./householdAccess.js', () => ({ resolveHouseholdAccess: vi.fn() }));

vi.mock('../config/env.js', () => ({
  GmailOAuthConfigurationError: class GmailOAuthConfigurationError extends Error {},
  getGoogleOAuthTokenEncryptionKey: () => Buffer.alloc(32, 7),
  getGmailOAuthConfiguration: () => ({
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    callbackUrl: 'http://localhost:4000/api/integrations/gmail/callback',
    tokenEncryptionKey: Buffer.alloc(32, 7)
  })
}));

vi.mock('../models/GmailConnection.js', () => ({
  GmailConnectionModel: {
    findOneAndUpdate: findOneAndUpdateMock,
    find: findMock,
    findOne: findOneMock,
    updateOne: updateOneMock,
    findOneAndDelete: findOneAndDeleteMock
  }
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        setCredentials = setCredentialsMock;
        refreshAccessToken = refreshAccessTokenMock;
        revokeToken = revokeTokenMock;
      }
    },
    gmail: () => ({
      users: {
        labels: { list: labelsListMock },
        messages: { list: messagesListMock, get: messagesGetMock }
      }
    })
  }
}));

import {
  disconnectGmailConnection,
  getGmailLabels,
  getGmailPreferences,
  getGmailSenders,
  listGmailConnections,
  matchesGmailMonitoringPreferences,
  GmailConnectionAlreadyLinkedError,
  saveGmailAuthorization,
  updateGmailPreferences
} from './gmailConnections.js';

const ownerId = '65f1a4b2c3d4e5f678901234';
const otherUserId = '65f1a4b2c3d4e5f678901235';
const connectionId = '65f1a4b2c3d4e5f678901236';

function storedConnection(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(ownerId),
    email: 'parent@example.com',
    encryptedAccessToken: 'v1.invalid',
    encryptedRefreshToken: 'v1.invalid',
    accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1_000),
    status: 'connected',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

function validConnection(overrides: Record<string, unknown> = {}) {
  return storedConnection({
    encryptedAccessToken: encryptGmailToken(
      'access-token',
      Buffer.alloc(32, 7)
    ),
    encryptedRefreshToken: encryptGmailToken(
      'refresh-token',
      Buffer.alloc(32, 7)
    ),
    ...overrides
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  findOneMock.mockReturnValue({
    select: vi.fn().mockResolvedValue(null)
  });
  revokeTokenMock.mockResolvedValue({});
  refreshAccessTokenMock.mockResolvedValue({
    credentials: {
      access_token: 'refreshed-gmail-access',
      refresh_token: 'refresh-token',
      expiry_date: Date.now() + 60 * 60 * 1_000
    }
  });
  messagesListMock.mockResolvedValue({ data: { messages: [] } });
});

describe('Gmail connection storage and access', () => {
  it('encrypts callback credentials and preserves an existing refresh token when omitted', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        encryptedRefreshToken: 'v1.existing-refresh'
      })
    });
    findOneAndUpdateMock.mockResolvedValue({
      _id: new Types.ObjectId(connectionId),
      email: 'parent@example.com',
      status: 'connected',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    const summary = await saveGmailAuthorization(ownerId, 'parent@example.com', {
      access_token: 'access-token',
      expiry_date: Date.now() + 60_000
    });

    const [, update] = findOneAndUpdateMock.mock.calls[0];
    expect(update.$unset).toEqual({ monitoringApproval: 1, syncState: 1, reconnectReason: 1 });
    expect(update.$set.encryptedAccessToken).not.toContain('access-token');
    expect(update.$set).not.toHaveProperty('encryptedRefreshToken');
    expect(summary.email).toBe('parent@example.com');
    expect(summary).not.toHaveProperty('encryptedAccessToken');
  });

  it('does not mark a new Gmail connection connected without a refresh token', async () => {
    findOneAndUpdateMock.mockResolvedValue({
      _id: new Types.ObjectId(connectionId),
      email: 'parent@example.com',
      status: 'reconnect_required',
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await saveGmailAuthorization(ownerId, 'parent@example.com', {
      access_token: 'gmail-access-without-refresh'
    });

    const [, update] = findOneAndUpdateMock.mock.calls[0];
    expect(update.$set.status).toBe('reconnect_required');
  });

  it('retries a same-owner duplicate-key race without changing global uniqueness', async () => {
    findOneAndUpdateMock
      .mockRejectedValueOnce({ code: 11000, keyPattern: { email: 1 } })
      .mockResolvedValueOnce({
        _id: new Types.ObjectId(connectionId),
        email: 'parent@example.com',
        status: 'connected',
        createdAt: new Date(),
        updatedAt: new Date()
      });
    const lean = vi.fn().mockResolvedValue({ user: new Types.ObjectId(ownerId) });
    const select = vi.fn().mockReturnValue({ lean });
    findOneMock.mockReturnValue({ select });

    const summary = await saveGmailAuthorization(ownerId, 'parent@example.com', {
      access_token: 'access-token'
    });

    expect(summary.email).toBe('parent@example.com');
    expect(findOneAndUpdateMock).toHaveBeenCalledTimes(2);
    expect(findOneMock).toHaveBeenCalledWith({ email: 'parent@example.com' });
    expect(select).toHaveBeenCalledWith('user');
  });

  it('rejects a duplicate mailbox owned by another ParentSOS user without exposing identity', async () => {
    findOneAndUpdateMock.mockRejectedValue({
      code: 11000,
      keyPattern: { email: 1 },
      keyValue: { email: 'private@example.com' }
    });
    const lean = vi.fn().mockResolvedValue({
      user: new Types.ObjectId('65f1a4b2c3d4e5f678901235')
    });
    const select = vi.fn().mockReturnValue({ lean });
    findOneMock.mockReturnValue({ select });

    const failure = await saveGmailAuthorization(ownerId, 'parent@example.com', {
      access_token: 'access-token'
    }).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(GmailConnectionAlreadyLinkedError);
    expect(failure).toMatchObject({ ownerScenario: 'different_user' });
    expect(JSON.stringify(failure)).not.toContain('private@example.com');
    expect(findOneAndUpdateMock).toHaveBeenCalledTimes(1);
  });

  it('lists only the signed-in user’s connections without selecting credentials', async () => {
    const connection = storedConnection();
    const lean = vi.fn().mockResolvedValue([connection]);
    const sort = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ sort });
    findMock.mockReturnValue({ select });

    const result = await listGmailConnections(ownerId);

    expect(findMock).toHaveBeenCalledWith({ user: new Types.ObjectId(ownerId) });
    expect(select).toHaveBeenCalledWith('email status createdAt updatedAt');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      id: connectionId,
      email: 'parent@example.com',
      status: 'connected'
    });
    expect(JSON.stringify(result)).not.toContain('encrypted');
  });

  it('does not retrieve another user’s labels or expose whether a connection exists', async () => {
    const select = vi.fn().mockResolvedValue(null);
    findOneMock.mockReturnValue({ select });

    const result = await getGmailLabels(otherUserId, connectionId);

    expect(findOneMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(otherUserId)
    });
    expect(result).toEqual({ status: 'not-found' });
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('retrieves labels using decrypted credentials', async () => {
    const select = vi.fn().mockResolvedValue(
      validConnection()
    );
    findOneMock.mockReturnValue({ select });
    labelsListMock.mockResolvedValue({
      data: {
        labels: [
          { id: 'INBOX', name: 'Inbox', type: 'system', messagesTotal: 4 }
        ]
      }
    });

    const result = await getGmailLabels(ownerId, connectionId);

    expect(setCredentialsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        access_token: 'access-token',
        refresh_token: 'refresh-token'
      })
    );
    expect(result).toEqual({
      status: 'ok',
      labels: [
        { id: 'INBOX', name: 'Inbox', type: 'system', messagesTotal: 4 }
      ]
    });
  });

  it('refreshes expired Gmail credentials and persists the new tokens encrypted', async () => {
    const connection = validConnection({
      accessTokenExpiresAt: new Date(Date.now() - 1_000)
    });
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(connection)
    });
    updateOneMock.mockResolvedValue({ matchedCount: 1 });
    labelsListMock.mockResolvedValue({ data: { labels: [] } });

    await expect(getGmailLabels(ownerId, connectionId)).resolves.toEqual({
      status: 'ok',
      labels: []
    });

    expect(refreshAccessTokenMock).toHaveBeenCalledOnce();
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      {
        $set: expect.objectContaining({
          encryptedAccessToken: expect.any(String),
          encryptedRefreshToken: expect.any(String),
          accessTokenExpiresAt: expect.any(Date)
        })
      }
    );
    const persisted = updateOneMock.mock.calls[0][1].$set;
    expect(
      decryptGmailToken(persisted.encryptedAccessToken, Buffer.alloc(32, 7))
    ).toBe('refreshed-gmail-access');
    expect(persisted.accessTokenExpiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('marks an expired Gmail connection reconnect-required when its refresh token is missing', async () => {
    const connection = validConnection({
      encryptedRefreshToken: undefined,
      accessTokenExpiresAt: new Date(Date.now() - 1_000)
    });
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(connection)
    });
    updateOneMock.mockResolvedValue({ matchedCount: 1 });

    await expect(getGmailLabels(ownerId, connectionId)).resolves.toEqual({
      status: 'reconnect-required'
    });
    expect(refreshAccessTokenMock).not.toHaveBeenCalled();
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      {
        $set: { status: 'reconnect_required' },
        $unset: { monitoringApproval: 1, syncState: 1 },
        $inc: { monitoringRevision: 1 }
      }
    );
  });

  it('treats invalid_client during Gmail refresh as configuration failure', async () => {
    const connection = validConnection({
      accessTokenExpiresAt: new Date(Date.now() - 1_000)
    });
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(connection)
    });
    refreshAccessTokenMock.mockRejectedValue({
      response: {
        status: 401,
        data: { error: 'invalid_client' }
      }
    });

    await expect(getGmailLabels(ownerId, connectionId)).rejects.toThrow(
      'Google rejected the configured OAuth client credentials.'
    );
    expect(updateOneMock).not.toHaveBeenCalled();
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('marks a connection for reconnection after provider authorization is rejected', async () => {
    const select = vi.fn().mockResolvedValue(validConnection());
    findOneMock.mockReturnValue({ select });
    labelsListMock.mockRejectedValue({
      response: { status: 401 }
    });
    updateOneMock.mockResolvedValue({ acknowledged: true });

    const result = await getGmailLabels(ownerId, connectionId);

    expect(result).toEqual({ status: 'reconnect-required' });
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { status: 'reconnect_required' }, $unset: { monitoringApproval: 1, syncState: 1 }, $inc: { monitoringRevision: 1 } }
    );
  });

  it('does not mark a Gmail connection reconnect-required for a provider quota response', async () => {
    const select = vi.fn().mockResolvedValue(validConnection());
    findOneMock.mockReturnValue({ select });
    labelsListMock.mockRejectedValue({
      response: {
        status: 403,
        data: {
          error: {
            errors: [{ reason: 'userRateLimitExceeded' }]
          }
        }
      }
    });

    await expect(getGmailLabels(ownerId, connectionId)).resolves.toEqual({
      status: 'rate-limited'
    });
    expect(updateOneMock).not.toHaveBeenCalled();
  });

  it('returns reconnect-required without contacting Google for marked connections', async () => {
    const select = vi
      .fn()
      .mockResolvedValue(storedConnection({ status: 'reconnect_required' }));
    findOneMock.mockReturnValue({ select });

    await expect(getGmailLabels(ownerId, connectionId)).resolves.toEqual({
      status: 'reconnect-required'
    });
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('searches recent From headers locally by name/email and deduplicates normalized addresses', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    messagesListMock.mockResolvedValue({
      data: {
        messages: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }],
        nextPageToken: 'next-page'
      }
    });
    messagesGetMock.mockImplementation(({ id }: { id: string }) =>
      Promise.resolve({
        data: {
          payload: {
            headers: [
              {
                name: 'From',
                value:
                  id === 'm2'
                    ? 'Daycare Updates <updates@daycare.example>'
                    : id === 'm1'
                      ? '=?UTF-8?B?U2Nob29sIE9mZmljZQ==?= <OFFICE@school.example>'
                      : 'Another Name <office@school.example>'
              }
            ]
          }
        }
      })
    );

    const result = await getGmailSenders(ownerId, connectionId, {
      search: 'SCHOOL',
      limit: 3
    });

    expect(result).toEqual({
      status: 'ok',
      senders: [{ name: 'School Office', email: 'office@school.example' }],
      nextPageToken: 'next-page'
    });
    expect(messagesListMock).toHaveBeenCalledWith({
      userId: 'me',
      maxResults: 3,
      pageToken: undefined
    });
    expect(messagesGetMock).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'me',
        format: 'metadata',
        metadataHeaders: ['From']
      })
    );
    expect(messagesGetMock).toHaveBeenCalledTimes(3);
  });

  it('matches sender email addresses as well as display names', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    messagesListMock.mockResolvedValue({
      data: { messages: [{ id: 'm1' }] }
    });
    messagesGetMock.mockResolvedValue({
      data: {
        payload: {
          headers: [
            {
              name: 'From',
              value: 'School Office <office@school.example>'
            }
          ]
        }
      }
    });

    await expect(
      getGmailSenders(ownerId, connectionId, {
        search: 'SCHOOL.EXAMPLE',
        limit: 25
      })
    ).resolves.toMatchObject({
      status: 'ok',
      senders: [{ name: 'School Office', email: 'office@school.example' }]
    });
  });

  it('browses recent unique senders and continues from a validated provider page', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    messagesListMock.mockResolvedValue({
      data: { messages: [{ id: 'm1' }], nextPageToken: 'next-page' }
    });
    messagesGetMock.mockResolvedValue({
      data: {
        payload: {
          headers: [{ name: 'From', value: 'office@school.example' }]
        }
      }
    });

    const result = await getGmailSenders(ownerId, connectionId, {
      search: '',
      limit: 25,
      pageToken: 'previous-page'
    });

    expect(result).toEqual({
      status: 'ok',
      senders: [
        { name: 'office@school.example', email: 'office@school.example' }
      ],
      nextPageToken: 'next-page'
    });
    expect(messagesListMock).toHaveBeenCalledWith({
      userId: 'me',
      maxResults: 25,
      pageToken: 'previous-page'
    });
  });

  it('does not inspect another user’s sender data and marks expired sender authorization', async () => {
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue(null)
    });
    await expect(
      getGmailSenders(otherUserId, connectionId, { search: '', limit: 25 })
    ).resolves.toEqual({ status: 'not-found' });
    expect(messagesListMock).not.toHaveBeenCalled();

    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    messagesListMock.mockRejectedValueOnce({
      response: { status: 401 }
    });
    updateOneMock.mockResolvedValue({ acknowledged: true });

    await expect(
      getGmailSenders(ownerId, connectionId, { search: '', limit: 25 })
    ).resolves.toEqual({ status: 'reconnect-required' });
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { status: 'reconnect_required' }, $unset: { monitoringApproval: 1, syncState: 1 }, $inc: { monitoringRevision: 1 } }
    );
  });

  it('returns rate-limit and invalid-page-token outcomes without changing credentials', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    messagesListMock.mockRejectedValueOnce({
      response: { status: 429 }
    });
    await expect(
      getGmailSenders(ownerId, connectionId, { search: '', limit: 25 })
    ).resolves.toEqual({ status: 'rate-limited' });
    expect(updateOneMock).not.toHaveBeenCalled();

    messagesListMock.mockRejectedValueOnce({
      response: { status: 400 }
    });
    await expect(
      getGmailSenders(ownerId, connectionId, {
        search: 'school',
        limit: 25,
        pageToken: 'invalid-page'
      })
    ).resolves.toEqual({ status: 'invalid-page-token' });
  });

  it('returns reconnect-required for marked sender connections without calling Gmail', async () => {
    findOneMock.mockReturnValue({
      select: vi
        .fn()
        .mockResolvedValue(storedConnection({ status: 'reconnect_required' }))
    });

    await expect(
      getGmailSenders(ownerId, connectionId, { search: '', limit: 25 })
    ).resolves.toEqual({ status: 'reconnect-required' });
    expect(messagesListMock).not.toHaveBeenCalled();
  });

  it('reads preferences by connection owner and preserves them during reconnection', async () => {
    const preferences = {
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX'],
      status: 'reconnect_required'
    };
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(null)
        })
      })
    });
    await expect(
      getGmailPreferences(otherUserId, connectionId)
    ).resolves.toEqual({ status: 'not-found' });

    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(preferences)
        })
      })
    });
    await expect(
      getGmailPreferences(ownerId, connectionId)
    ).resolves.toEqual({
      status: 'ok',
      preferences: {
        senderEmails: ['office@school.example'],
        labelIds: ['INBOX'],
        blockedSenderEmails: [], blockedLabelIds: [], revision: 0,
        connectionStatus: 'reconnect_required'
      }
    });
  });

  it('validates account-owned labels before saving preferences', async () => {
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({ status: 'connected' })
    });
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    labelsListMock.mockResolvedValue({
      data: { labels: [{ id: 'INBOX', name: 'Inbox' }] }
    });
    findOneAndUpdateMock.mockResolvedValue({
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX'],
      status: 'connected'
    });

    const result = await updateGmailPreferences(ownerId, connectionId, {
      senderEmails: ['office@school.example'],
      labelIds: ['INBOX']
    });

    expect(result).toEqual({
      status: 'ok',
      preferences: {
        senderEmails: ['office@school.example'],
        labelIds: ['INBOX'],
        blockedSenderEmails: [], blockedLabelIds: [], revision: 0,
        connectionStatus: 'connected'
      }
    });
    expect(findOneAndUpdateMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId), user: new Types.ObjectId(ownerId),
        monitoringRevision: { $in: [0, null] }
      },
      {
        $set: {
          senderEmails: ['office@school.example'], labelIds: ['INBOX'],
          blockedSenderEmails: [], blockedLabelIds: []
        },
        $inc: { monitoringRevision: 1 }, $unset: { monitoringApproval: 1, syncState: 1 }
      },
      expect.objectContaining({ returnDocument: 'after' as const, runValidators: true })
    );

    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({ status: 'connected' })
    });
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue(validConnection())
    });
    await expect(
      updateGmailPreferences(ownerId, connectionId, {
        senderEmails: ['office@school.example'],
        labelIds: ['NOT_FROM_ACCOUNT']
      })
    ).resolves.toEqual({ status: 'invalid-labels' });
    expect(findOneAndUpdateMock).toHaveBeenCalledTimes(1);
  });

  it('does not allow another user to update preferences for a Gmail connection', async () => {
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue(null)
    });

    await expect(
      updateGmailPreferences(otherUserId, connectionId, {
        senderEmails: ['office@school.example'],
        labelIds: []
      })
    ).resolves.toEqual({ status: 'not-found' });
    expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('allows explicit clearing while reconnect is required and uses union matching semantics', async () => {
    findOneMock.mockReturnValueOnce({
      select: vi.fn().mockResolvedValue({ status: 'reconnect_required' })
    });
    findOneAndUpdateMock.mockResolvedValue({
      senderEmails: [],
      labelIds: [],
      status: 'reconnect_required'
    });

    await expect(
      updateGmailPreferences(ownerId, connectionId, {
        senderEmails: [],
        labelIds: []
      })
    ).resolves.toEqual({
      status: 'ok',
      preferences: {
        senderEmails: [],
        labelIds: [],
        blockedSenderEmails: [], blockedLabelIds: [], revision: 0,
        connectionStatus: 'reconnect_required'
      }
    });
    expect(labelsListMock).not.toHaveBeenCalled();
    expect(
      matchesGmailMonitoringPreferences(
        { senderEmails: [], labelIds: [] },
        'office@school.example',
        ['INBOX']
      )
    ).toBe(false);
    expect(
      matchesGmailMonitoringPreferences(
        { senderEmails: ['office@school.example'], labelIds: ['INBOX'] },
        'other@example.test',
        ['INBOX']
      )
    ).toBe(true);
    expect(
      matchesGmailMonitoringPreferences(
        { senderEmails: ['office@school.example'], labelIds: ['INBOX'] },
        'office@school.example',
        []
      )
    ).toBe(true);
  });

  it('revokes and deletes only a connection owned by the signed-in user', async () => {
    const select = vi.fn().mockResolvedValue(
      validConnection()
    );
    findOneAndDeleteMock.mockReturnValue({ select });

    await expect(
      disconnectGmailConnection(ownerId, connectionId)
    ).resolves.toBe(true);

    expect(select).toHaveBeenCalledBefore(revokeTokenMock);
    expect(revokeTokenMock).toHaveBeenCalledWith('refresh-token');
    expect(findOneAndDeleteMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(ownerId)
    });
  });

  it('does not revoke or remove another user’s Gmail connection', async () => {
    const select = vi.fn().mockResolvedValue(null);
    findOneAndDeleteMock.mockReturnValue({ select });

    await expect(
      disconnectGmailConnection(otherUserId, connectionId)
    ).resolves.toBe(false);

    expect(findOneAndDeleteMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(otherUserId)
    });
    expect(revokeTokenMock).not.toHaveBeenCalled();

  });

  it('removes local access even when Google revocation fails', async () => {
    const select = vi.fn().mockResolvedValue(validConnection());
    findOneAndDeleteMock.mockReturnValue({ select });
    revokeTokenMock.mockRejectedValue(new Error('provider failure'));

    await expect(
      disconnectGmailConnection(ownerId, connectionId)
    ).resolves.toBe(true);
    expect(findOneAndDeleteMock).toHaveBeenCalledTimes(1);
  });
});

describe('Gmail monitoring authorization', () => {
  const household = { id: new Types.ObjectId().toString(), createdAt: new Date(), updatedAt: new Date() };
  const enable = { enabled: true, monitoringApproved: true, revision: 0, policyVersion: monitoringPolicyVersion } as const;
  const scope = {
    senderEmails: ['office@school.example'], labelIds: ['Label_1'],
    blockedSenderEmails: ['blocked@school.example'], blockedLabelIds: ['Label_2']
  };
  function read(value: unknown) {
    findOneMock.mockReturnValueOnce({ select: vi.fn().mockResolvedValue(value) });
  }

  beforeEach(() => {
    vi.mocked(resolveHouseholdAccess).mockResolvedValue({ role: 'owner', household });
    labelsListMock.mockResolvedValue({ data: { labels: [
      { id: 'Label_1', name: 'Allowed' }, { id: 'Label_2', name: 'Blocked' }
    ] } });
  });

  it('defaults legacy accounts to disabled and limits monitoring to the signed-in mailbox owner', async () => {
    read(storedConnection());
    expect(await getGmailMonitoring(ownerId, connectionId)).toEqual({
      status: 'ok', monitoring: {
        enabled: false, revision: 0, policyVersion: monitoringPolicyVersion, approvedAt: null,
        connectionStatus: 'connected', scope: { senderEmails: [], labelIds: [], blockedSenderEmails: [], blockedLabelIds: [] }
      }
    });
    read(null);
    read(null);
    expect(await getGmailMonitoring(otherUserId, connectionId)).toEqual({ status: 'not-found' });
    expect(await updateGmailMonitoring(otherUserId, connectionId, enable)).toEqual({ status: 'not-found' });
    expect(findOneMock).toHaveBeenLastCalledWith({
      _id: new Types.ObjectId(connectionId), user: new Types.ObjectId(otherUserId)
    });
    expect(resolveHouseholdAccess).not.toHaveBeenCalled();
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('records explicit owner approval, time, household, policy and exact scope with a conditional write', async () => {
    read(storedConnection(scope));
    read(validConnection());
    findOneAndUpdateMock.mockImplementationOnce(async (_, update) =>
      storedConnection({ ...scope, ...update.$set, monitoringRevision: 1 }));
    const result = await updateGmailMonitoring(ownerId, connectionId, enable);
    expect(result).toMatchObject({ status: 'ok', monitoring: { enabled: true, revision: 1, scope, approvedAt: expect.any(Date) } });
    expect(JSON.stringify(result)).not.toContain(ownerId);
    expect(JSON.stringify(result)).not.toContain('encrypted');
    expect(findOneAndUpdateMock).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(connectionId), user: new Types.ObjectId(ownerId), status: 'connected',
        monitoringRevision: { $in: [0, null] } },
      { $inc: { monitoringRevision: 1 }, $set: { syncState: { failureCount: 0 }, monitoringApproval: {
        ...scope, approvedBy: new Types.ObjectId(ownerId), householdId: new Types.ObjectId(household.id),
        approvedRevision: 1, approvedAt: expect.any(Date), policyVersion: monitoringPolicyVersion
      } } }, expect.anything());
    expect(messagesListMock).not.toHaveBeenCalled();
    expect(messagesGetMock).not.toHaveBeenCalled();
  });

  it('denies co-parents, missing households, empty selections, invalid grants and stale reviews', async () => {
    for (const role of ['coparent', null] as const) {
      vi.mocked(resolveHouseholdAccess).mockResolvedValueOnce(role ? { role, household } : null);
      read(storedConnection(scope));
      expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'owner-required' });
    }
    read(storedConnection());
    expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'invalid-scope' });
    read(storedConnection({ ...scope, status: 'reconnect_required' }));
    expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'reconnect-required' });
    read(storedConnection({ ...scope, monitoringRevision: 1 }));
    read(storedConnection(scope));
    expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'stale' });
    expect(await updateGmailMonitoring(ownerId, connectionId, { ...enable, policyVersion: 'old' })).toEqual({ status: 'stale' });
    expect(findOneAndUpdateMock).not.toHaveBeenCalled();
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('detects revoked sender-only access and rejects a concurrent disable during approval', async () => {
    read(storedConnection({ senderEmails: scope.senderEmails }));
    read(validConnection());
    labelsListMock.mockRejectedValueOnce({ response: { status: 401 } });
    expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'reconnect-required' });
    expect(updateOneMock.mock.calls[0][1].$unset).toEqual({ monitoringApproval: 1, syncState: 1 });
    read(storedConnection(scope));
    read(validConnection());
    findOneAndUpdateMock.mockResolvedValueOnce(null);
    expect(await updateGmailMonitoring(ownerId, connectionId, enable)).toEqual({ status: 'stale' });
  });

  it('can disable immediately even without a household or working provider', async () => {
    findOneAndUpdateMock.mockResolvedValueOnce(storedConnection({ ...scope, status: 'reconnect_required' }));
    expect(await updateGmailMonitoring(ownerId, connectionId, { enabled: false }))
      .toMatchObject({ status: 'ok', monitoring: { enabled: false, approvedAt: null } });
    expect(findOneAndUpdateMock).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(connectionId), user: new Types.ObjectId(ownerId) },
      { $unset: { monitoringApproval: 1, syncState: 1 }, $inc: { monitoringRevision: 1 } }, expect.anything());
    expect(resolveHouseholdAccess).not.toHaveBeenCalled();
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('preserves omitted blocks and active approval for reductions, invalidates expansions and clearing', async () => {
    for (const [input, invalidates] of [
      [{ senderEmails: [], labelIds: scope.labelIds }, false],
      [{ ...scope, blockedSenderEmails: [...scope.blockedSenderEmails, 'extra@example.test'] }, false],
      [{ ...scope, blockedSenderEmails: [] }, true],
      [{ ...scope, blockedLabelIds: [] }, true],
      [{ ...scope, senderEmails: ['new@example.test'] }, true],
      [{ senderEmails: [], labelIds: [] }, true]
    ] satisfies [GmailPreferencesInput, boolean][]) {
      read(storedConnection({ ...scope, monitoringRevision: 2 }));
      findOneAndUpdateMock.mockResolvedValueOnce(storedConnection({ ...scope, ...input, monitoringRevision: 3 }));
      const result = await updateGmailPreferences(ownerId, connectionId, input);
      expect(result).toMatchObject({ status: 'ok', preferences: { ...scope, ...input, revision: 3 } });
      const [filter, update] = findOneAndUpdateMock.mock.calls.at(-1)!;
      expect(filter.monitoringRevision).toBe(2);
      expect(update.$set).toEqual({ ...scope, ...input });
      expect(update.$inc).toEqual({ monitoringRevision: 1 });
      expect(!!update.$unset?.monitoringApproval).toBe(invalidates);
    }
    expect(labelsListMock).not.toHaveBeenCalled();
  });

  it('rejects conflicts with retained blocks and labels absent from the targeted second account', async () => {
    read(storedConnection(scope));
    expect(await updateGmailPreferences(ownerId, connectionId, {
      senderEmails: scope.blockedSenderEmails, labelIds: []
    })).toEqual({ status: 'conflict' });
    const second = new Types.ObjectId();
    read(storedConnection({ _id: second }));
    read(validConnection({ _id: second }));
    expect(await updateGmailPreferences(ownerId, second.toString(), {
      ...scope, blockedLabelIds: ['Label_from_other_account']
    })).toEqual({ status: 'invalid-labels' });
    expect(findOneMock).toHaveBeenLastCalledWith({ _id: second, user: new Types.ObjectId(ownerId) });
    expect(findOneAndUpdateMock).not.toHaveBeenCalled();
  });
});
