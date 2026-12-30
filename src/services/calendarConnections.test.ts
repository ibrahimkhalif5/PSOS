import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import { encryptGoogleOAuthToken } from './gmailTokenEncryption.js';

const {
  findOneAndUpdateMock,
  findMock,
  findOneMock,
  updateOneMock,
  deleteOneMock,
  calendarListMock,
  calendarListGetMock,
  eventsListMock,
  eventsInsertMock,
  eventsGetMock,
  eventsPatchMock,
  eventsDeleteMock,
  setCredentialsMock,
  refreshAccessTokenMock,
  gmailDeleteMock
} = vi.hoisted(() => ({
  findOneAndUpdateMock: vi.fn(),
  findMock: vi.fn(),
  findOneMock: vi.fn(),
  updateOneMock: vi.fn(),
  deleteOneMock: vi.fn(),
  calendarListMock: vi.fn(),
  calendarListGetMock: vi.fn(),
  eventsListMock: vi.fn(),
  eventsInsertMock: vi.fn(),
  eventsGetMock: vi.fn(),
  eventsPatchMock: vi.fn(),
  eventsDeleteMock: vi.fn(),
  setCredentialsMock: vi.fn(),
  refreshAccessTokenMock: vi.fn(),
  gmailDeleteMock: vi.fn()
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

vi.mock('../models/CalendarConnection.js', () => ({
  CalendarConnectionModel: {
    findOneAndUpdate: findOneAndUpdateMock,
    find: findMock,
    findOne: findOneMock,
    updateOne: updateOneMock,
    deleteOne: deleteOneMock
  }
}));

vi.mock('../models/GmailConnection.js', () => ({
  GmailConnectionModel: { deleteOne: gmailDeleteMock }
}));

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: class {
        setCredentials = setCredentialsMock;
        refreshAccessToken = refreshAccessTokenMock;
      }
    },
    calendar: () => ({
      calendarList: {
        list: calendarListMock,
        get: calendarListGetMock
      },
      events: {
        list: eventsListMock,
        insert: eventsInsertMock,
        get: eventsGetMock,
        patch: eventsPatchMock,
        delete: eventsDeleteMock
      }
    })
  }
}));

import { calendarEventsWriteScope } from './calendarScopes.js';
import {
  createCalendarEvent,
  deleteCalendarEvent,
  disconnectCalendarConnection,
  getCalendarWriteAuthorizationStatus,
  getAvailableCalendars,
  getSelectedCalendarIds,
  getUpcomingCalendarEvents,
  listCalendarConnections,
  saveCalendarAuthorization,
  updateCalendarEvent,
  updateSelectedCalendarIds
} from './calendarConnections.js';

const ownerId = '65f1a4b2c3d4e5f678901234';
const otherUserId = '65f1a4b2c3d4e5f678901235';
const connectionId = '65f1a4b2c3d4e5f678901236';
const key = Buffer.alloc(32, 7);

function storedConnection(overrides: Record<string, unknown> = {}) {
  return {
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(ownerId),
    email: 'parent@example.com',
    encryptedAccessToken: encryptGoogleOAuthToken('calendar-access', key),
    encryptedRefreshToken: encryptGoogleOAuthToken('calendar-refresh', key),
    accessTokenExpiresAt: new Date(Date.now() + 60 * 60 * 1_000),
    grantedScopes: [calendarEventsWriteScope],
    selectedCalendarIds: ['primary'],
    status: 'connected',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides
  };
}

function availableCalendars() {
  return {
    data: {
      items: [
        {
          id: 'primary',
          summary: 'Family',
          primary: true,
          timeZone: 'America/Toronto',
          accessRole: 'owner'
        },
        { id: 'work@example.com', summary: 'Work', accessRole: 'reader' }
      ]
    }
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  findOneMock.mockReturnValue({
    select: vi.fn().mockResolvedValue(null)
  });
  refreshAccessTokenMock.mockResolvedValue({
    credentials: {
      access_token: 'refreshed-calendar-access',
      refresh_token: 'calendar-refresh',
      expiry_date: Date.now() + 60 * 60 * 1_000
    }
  });
  calendarListMock.mockResolvedValue(availableCalendars());
  calendarListGetMock.mockResolvedValue({
    data: { id: 'primary', accessRole: 'writer' }
  });
  eventsGetMock.mockResolvedValue({
    data: {
      id: 'event-1',
      start: { dateTime: '2026-12-18T10:00:00-05:00' },
      end: { dateTime: '2026-12-18T11:00:00-05:00' }
    }
  });
});

describe('Calendar connection storage and access', () => {
  it('encrypts credentials and preserves existing refresh token and selected calendars', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        encryptedRefreshToken: 'v1.existing-refresh'
      })
    });
    findOneAndUpdateMock.mockResolvedValue({
      _id: new Types.ObjectId(connectionId),
      email: 'parent@example.com',
      status: 'connected',
      selectedCalendarIds: ['primary'],
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await saveCalendarAuthorization(ownerId, 'parent@example.com', {
      access_token: 'new-calendar-access',
      expiry_date: Date.now() + 60_000
    });

    const [, update] = findOneAndUpdateMock.mock.calls[0];
    expect(update.$set.encryptedAccessToken).not.toContain(
      'new-calendar-access'
    );
    expect(update.$set).not.toHaveProperty('encryptedRefreshToken');
    expect(update.$set).not.toHaveProperty('selectedCalendarIds');
    expect(update.$setOnInsert.selectedCalendarIds).toEqual([]);
  });

  it('does not mark a new Calendar connection connected without a refresh token', async () => {
    findOneAndUpdateMock.mockResolvedValue({
      _id: new Types.ObjectId(connectionId),
      email: 'parent@example.com',
      status: 'reconnect_required',
      selectedCalendarIds: [],
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await saveCalendarAuthorization(ownerId, 'parent@example.com', {
      access_token: 'calendar-access-without-refresh'
    });

    const [, update] = findOneAndUpdateMock.mock.calls[0];
    expect(update.$set.status).toBe('reconnect_required');
  });

  it('lists only the signed-in user’s Calendar connections with selected IDs', async () => {
    const connection = storedConnection();
    const lean = vi.fn().mockResolvedValue([connection]);
    const sort = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ sort });
    findMock.mockReturnValue({ select });

    const result = await listCalendarConnections(ownerId);

    expect(findMock).toHaveBeenCalledWith({ user: new Types.ObjectId(ownerId) });
    expect(select).toHaveBeenCalledWith(
      'email status selectedCalendarIds grantedScopes createdAt updatedAt'
    );
    expect(result[0]).toMatchObject({
      id: connectionId,
      email: 'parent@example.com',
      selectedCalendarIds: ['primary'],
      status: 'connected',
      canWriteEvents: true
    });

    expect(JSON.stringify(result)).not.toContain('calendar-access');
  });

  it('stores the exact OAuth scopes and reports whether event writing is enabled', async () => {
    findOneAndUpdateMock.mockResolvedValue({
      _id: new Types.ObjectId(connectionId),
      email: 'parent@example.com',
      status: 'connected',
      selectedCalendarIds: ['primary'],
      grantedScopes: [
        'https://www.googleapis.com/auth/calendar.events.readonly',
        calendarEventsWriteScope
      ],
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await saveCalendarAuthorization(ownerId, 'parent@example.com', {
      access_token: 'new-calendar-access',
      refresh_token: 'new-calendar-refresh',
      scope: `https://www.googleapis.com/auth/calendar.events.readonly ${calendarEventsWriteScope}`
    });

    const [, update] = findOneAndUpdateMock.mock.calls[0];
    expect(update.$set.grantedScopes).toEqual([
      'https://www.googleapis.com/auth/calendar.events.readonly',
      calendarEventsWriteScope
    ]);
  });

  it('never upserts a new connection during write-scope reauthorization', async () => {
    findOneAndUpdateMock.mockResolvedValue(null);

    await expect(
      saveCalendarAuthorization(
        ownerId,
        'different-google-account@example.com',
        {
          access_token: 'new-calendar-access',
          scope: calendarEventsWriteScope
        },
        { expectedConnectionId: connectionId }
      )
    ).resolves.toBeNull();

    const [filter, , options] = findOneAndUpdateMock.mock.calls[0];
    expect(filter).toEqual({
      user: new Types.ObjectId(ownerId),
      email: 'different-google-account@example.com',
      _id: new Types.ObjectId(connectionId)
    });
    expect(options).not.toHaveProperty('upsert');
  });

  it('requires explicit write authorization and connection ownership', async () => {
    const select = vi.fn().mockReturnThis();
    const lean = vi.fn().mockReturnThis();
    const exec = vi.fn().mockResolvedValue(
      storedConnection({ grantedScopes: [] })
    );
    findOneMock.mockReturnValue({ select, lean, exec });

    await expect(
      getCalendarWriteAuthorizationStatus(ownerId, connectionId)
    ).resolves.toEqual({
      status: 'ok',
      value: { email: 'parent@example.com' }
    });

    expect(findOneMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(ownerId)
    });
    expect(select).toHaveBeenCalledWith('email status grantedScopes');
  });

  it('does not request write consent again after the scope is stored', async () => {
    const select = vi.fn().mockReturnThis();
    const lean = vi.fn().mockReturnThis();
    const exec = vi.fn().mockResolvedValue(
      storedConnection({ grantedScopes: [calendarEventsWriteScope] })
    );
    findOneMock.mockReturnValue({ select, lean, exec });

    await expect(
      getCalendarWriteAuthorizationStatus(ownerId, connectionId)
    ).resolves.toEqual({ status: 'already-authorized' });
  });

  it('returns available calendars with safe display metadata', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });

    const result = await getAvailableCalendars(ownerId, connectionId);

    expect(findOneMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(ownerId)
    });
    expect(calendarListMock).toHaveBeenCalledWith({
      maxResults: 250,
      minAccessRole: 'reader',
      showHidden: false
    });
    expect(result).toEqual({
      status: 'ok',
      value: [
        {
          id: 'primary',
          summary: 'Family',
          primary: true,
          timeZone: 'America/Toronto',
          accessRole: 'owner'
        },
        { id: 'work@example.com', summary: 'Work', accessRole: 'reader' }
      ]
    });
  });

  it('retrieves all pages when listing available calendars', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    calendarListMock
      .mockReset()
      .mockResolvedValueOnce({
        data: {
          items: [{ id: 'primary', summary: 'Family' }],
          nextPageToken: 'next-page'
        }
      })
      .mockResolvedValueOnce({
        data: { items: [{ id: 'work', summary: 'Work' }] }
      });

    const result = await getAvailableCalendars(ownerId, connectionId);

    expect(calendarListMock).toHaveBeenNthCalledWith(1, {
      maxResults: 250,
      minAccessRole: 'reader',
      showHidden: false
    });
    expect(calendarListMock).toHaveBeenNthCalledWith(2, {
      maxResults: 250,
      minAccessRole: 'reader',
      showHidden: false,
      pageToken: 'next-page'
    });
    expect(result).toMatchObject({
      status: 'ok',
      value: [
        { id: 'primary', summary: 'Family' },
        { id: 'work', summary: 'Work' }
      ]
    });
  });

  it('reads and updates selected calendars only for the owning user', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    updateOneMock.mockResolvedValue({ acknowledged: true });

    await expect(
      getSelectedCalendarIds(ownerId, connectionId)
    ).resolves.toMatchObject({ status: 'ok', value: ['primary'] });

    const update = await updateSelectedCalendarIds(ownerId, connectionId, [
      'primary',
      'work@example.com'
    ]);

    expect(update).toEqual({
      status: 'ok',
      value: ['primary', 'work@example.com']
    });
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { selectedCalendarIds: ['primary', 'work@example.com'] } }
    );
  });

  it('rejects unavailable calendars without changing the saved selection', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });

    await expect(
      updateSelectedCalendarIds(ownerId, connectionId, ['private-calendar'])
    ).resolves.toEqual({ status: 'calendar-not-available' });
    expect(updateOneMock).not.toHaveBeenCalled();
  });

  it('does not expose calendars belonging to another user', async () => {
    const select = vi.fn().mockResolvedValue(null);
    findOneMock.mockReturnValue({ select });

    await expect(
      getAvailableCalendars(otherUserId, connectionId)
    ).resolves.toEqual({ status: 'not-found' });
    expect(calendarListMock).not.toHaveBeenCalled();
  });

  it('returns selected upcoming event fields with the requested bounded page size', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    eventsListMock.mockResolvedValue({
      data: {
        items: [
          {
            id: 'event-1',
            summary: 'School meeting',
            status: 'confirmed',
            start: { dateTime: '2026-11-27T15:00:00Z' },
            end: { dateTime: '2026-11-27T15:30:00Z' },
            description: 'private details',
            location: 'private location',
            attendees: [{ email: 'private@example.com' }]
          }
        ]
      }
    });

    const result = await getUpcomingCalendarEvents(
      ownerId,
      connectionId,
      'primary',
      { maxResults: 10 }
    );

    expect(eventsListMock).toHaveBeenCalledWith(
      expect.objectContaining({
        calendarId: 'primary',
        maxResults: 10,
        orderBy: 'startTime',
        singleEvents: true,
        timeMin: expect.any(String),
        fields:
          'nextPageToken,items(id,summary,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone))'
      })
    );
    expect(result).toEqual({
      status: 'ok',
      value: {
        events: [
          {
            id: 'event-1',
            summary: 'School meeting',
            status: 'confirmed',
            start: { dateTime: '2026-11-27T15:00:00Z' },
            end: { dateTime: '2026-11-27T15:30:00Z' }
          }
        ]
      }
    });
    expect(JSON.stringify(result)).not.toContain('private details');
    expect(JSON.stringify(result)).not.toContain('private location');
    expect(JSON.stringify(result)).not.toContain('private@example.com');
  });

  it('requests more than ten events and returns the provider continuation token', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    const items = Array.from({ length: 12 }, (_, index) => ({
      id: `event-${index + 1}`,
      summary: `Event ${index + 1}`,
      start: {
        dateTime: new Date(
          Date.UTC(2026, 11, 6, 9 + index, 0, 0)
        ).toISOString()
      }
    }));
    eventsListMock.mockResolvedValue({
      data: { items, nextPageToken: 'next-page-token' }
    });

    const options = {
      maxResults: 25,
      pageToken: 'previous-page-token',
      timeMin: '2026-12-01T00:00:00Z',
      timeMax: '2027-01-01T00:00:00Z'
    };
    const result = await getUpcomingCalendarEvents(
      ownerId,
      connectionId,
      'primary',
      options
    );

    expect(eventsListMock).toHaveBeenCalledWith({
      calendarId: 'primary',
      maxResults: 25,
      orderBy: 'startTime',
      singleEvents: true,
      timeMin: options.timeMin,
      timeMax: options.timeMax,
      pageToken: options.pageToken,
      fields:
        'nextPageToken,items(id,summary,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone))'
    });
    expect(result).toMatchObject({
      status: 'ok',
      value: {
        events: expect.arrayContaining([
          expect.objectContaining({ id: 'event-1' }),
          expect.objectContaining({ id: 'event-12' })
        ]),
        nextPageToken: 'next-page-token'
      }
    });
    if (result.status === 'ok') expect(result.value.events).toHaveLength(12);
  });

  it('refreshes an expired Calendar token, persists it encrypted, then reads events', async () => {
    const connection = storedConnection({
      accessTokenExpiresAt: new Date(Date.now() - 1_000)
    });
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(connection)
    });
    updateOneMock.mockResolvedValue({ matchedCount: 1 });
    eventsListMock.mockResolvedValue({ data: { items: [{ id: 'after-refresh' }] } });

    const result = await getUpcomingCalendarEvents(
      ownerId,
      connectionId,
      'primary',
      { maxResults: 10 }
    );

    expect(refreshAccessTokenMock).toHaveBeenCalledOnce();
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      {
        $set: expect.objectContaining({
          encryptedAccessToken: expect.any(String),
          accessTokenExpiresAt: expect.any(Date),
          encryptedRefreshToken: expect.any(String)
        })
      }
    );
    const persisted = updateOneMock.mock.calls[0][1].$set;
    expect(persisted.encryptedAccessToken).not.toContain(
      'refreshed-calendar-access'
    );
    expect(persisted.accessTokenExpiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(result).toMatchObject({
      status: 'ok',
      value: { events: [{ id: 'after-refresh' }] }
    });
  });

  it('marks an expired Calendar connection reconnect-required when no refresh token exists', async () => {
    const connection = storedConnection({
      encryptedRefreshToken: undefined,
      accessTokenExpiresAt: new Date(Date.now() - 1_000)
    });
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(connection)
    });
    updateOneMock.mockResolvedValue({ matchedCount: 1 });

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10
      })
    ).resolves.toEqual({ status: 'reconnect-required' });
    expect(refreshAccessTokenMock).not.toHaveBeenCalled();
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { status: 'reconnect_required' } }
    );
  });

  it('marks a Calendar connection reconnect-required after a Google API 401', async () => {
    findOneMock.mockReturnValue({
      select: vi.fn().mockResolvedValue(storedConnection())
    });
    updateOneMock.mockResolvedValue({ matchedCount: 1 });
    eventsListMock.mockRejectedValue({ response: { status: 401 } });

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10
      })
    ).resolves.toEqual({ status: 'reconnect-required' });
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { status: 'reconnect_required' } }
    );
  });

  it('treats invalid_client during refresh as configuration failure, not a user reconnection', async () => {
    const connection = storedConnection({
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

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10
      })
    ).rejects.toThrow('Google rejected the configured OAuth client credentials.');
    expect(updateOneMock).not.toHaveBeenCalled();
    expect(eventsListMock).not.toHaveBeenCalled();
  });

  it('reports Calendar quota responses without marking the connection for reconnection', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    eventsListMock.mockRejectedValue({
      response: {
        status: 403,
        data: { error: { errors: [{ reason: 'rateLimitExceeded' }] } }
      }
    });

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10
      })
    ).resolves.toEqual({ status: 'rate-limited' });
    expect(updateOneMock).not.toHaveBeenCalled();
  });

  it('passes continuation tokens through and returns an empty final page', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    eventsListMock
      .mockResolvedValueOnce({
        data: {
          items: [{ id: 'event-1' }],
          nextPageToken: 'next-page-token'
        }
      })
      .mockResolvedValueOnce({ data: { items: [] } });
    const options = {
      maxResults: 10,
      timeMin: '2026-12-01T00:00:00Z',
      timeMax: '2027-01-01T00:00:00Z'
    };

    const firstPage = await getUpcomingCalendarEvents(
      ownerId,
      connectionId,
      'primary',
      options
    );
    if (firstPage.status !== 'ok') throw new Error('Expected first page.');
    const nextPage = await getUpcomingCalendarEvents(
      ownerId,
      connectionId,
      'primary',
      { ...options, pageToken: firstPage.value.nextPageToken }
    );

    expect(eventsListMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        calendarId: 'primary',
        maxResults: 10,
        timeMin: options.timeMin,
        timeMax: options.timeMax,
        pageToken: 'next-page-token'
      })
    );
    expect(nextPage).toEqual({ status: 'ok', value: { events: [] } });
  });

  it('maps rejected continuation tokens to a safe client error result', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    eventsListMock.mockRejectedValue({ response: { status: 400 } });

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10,
        pageToken: 'stale-page-token'
      })
    ).resolves.toEqual({ status: 'invalid-page-token' });
  });

  it('requires a calendar to be selected before requesting events', async () => {
    const select = vi
      .fn()
      .mockResolvedValue(storedConnection({ selectedCalendarIds: [] }));
    findOneMock.mockReturnValue({ select });

    await expect(
      getUpcomingCalendarEvents(ownerId, connectionId, 'primary', {
        maxResults: 10
      })
    ).resolves.toEqual({ status: 'calendar-not-selected' });
    expect(eventsListMock).not.toHaveBeenCalled();
  });

  it('does not request events for a Calendar connection owned by another user', async () => {
    const select = vi.fn().mockResolvedValue(null);
    findOneMock.mockReturnValue({ select });

    await expect(
      getUpcomingCalendarEvents(otherUserId, connectionId, 'primary', {
        maxResults: 10
      })
    ).resolves.toEqual({ status: 'not-found' });
    expect(eventsListMock).not.toHaveBeenCalled();
  });

  describe('Calendar event writes', () => {
    const createInput = {
      calendarId: 'primary',
      title: 'School Parent Meeting',
      start: '2026-12-18T10:00:00-05:00',
      end: '2026-12-18T11:00:00-05:00',
      timeZone: 'America/Toronto',
      description: 'Meeting with school teacher',
      location: 'School Office'
    };

    it('inserts a selected event with no attendees or invitation delivery', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsInsertMock.mockResolvedValue({
        data: {
          id: 'event-created',
          summary: createInput.title,
          htmlLink: 'https://calendar.google.test/event-created',
          start: { dateTime: createInput.start, timeZone: createInput.timeZone },
          end: { dateTime: createInput.end, timeZone: createInput.timeZone },
          description: createInput.description,
          location: createInput.location,
          attendees: [{ email: 'must-not-be-returned@example.test' }]
        }
      });

      const result = await createCalendarEvent(
        ownerId,
        connectionId,
        createInput
      );

      expect(calendarListGetMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        fields: 'id,accessRole'
      });
      expect(eventsInsertMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        sendUpdates: 'none',
        requestBody: {
          summary: createInput.title,
          start: { dateTime: createInput.start, timeZone: createInput.timeZone },
          end: { dateTime: createInput.end, timeZone: createInput.timeZone },
          description: createInput.description,
          location: createInput.location
        },
        fields:
          'id,summary,htmlLink,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone),description,location'
      });
      expect(result).toMatchObject({
        status: 'ok',
        value: {
          id: 'event-created',
          summary: createInput.title,
          htmlLink: 'https://calendar.google.test/event-created'
        }
      });
      expect(JSON.stringify(result)).not.toContain('must-not-be-returned');
    });

    it('does not write without the new scope, selection, or editor role', async () => {
      const noWriteScope = vi.fn().mockResolvedValue(
        storedConnection({ grantedScopes: [] })
      );
      findOneMock.mockReturnValue({ select: noWriteScope });
      await expect(
        createCalendarEvent(ownerId, connectionId, createInput)
      ).resolves.toEqual({ status: 'write-authorization-required' });
      expect(calendarListGetMock).not.toHaveBeenCalled();

      const notSelected = vi.fn().mockResolvedValue(
        storedConnection({ selectedCalendarIds: [] })
      );
      findOneMock.mockReturnValue({ select: notSelected });
      await expect(
        createCalendarEvent(ownerId, connectionId, createInput)
      ).resolves.toEqual({ status: 'calendar-not-selected' });

      const ownerSelect = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select: ownerSelect });
      calendarListGetMock.mockResolvedValueOnce({
        data: { id: 'primary', accessRole: 'reader' }
      });
      await expect(
        createCalendarEvent(ownerId, connectionId, createInput)
      ).resolves.toEqual({ status: 'calendar-not-editable' });
      expect(eventsInsertMock).not.toHaveBeenCalled();
    });

    it('does not access another user’s connection and marks expired authorization', async () => {
      const notOwned = vi.fn().mockResolvedValue(null);
      findOneMock.mockReturnValue({ select: notOwned });
      await expect(
        createCalendarEvent(otherUserId, connectionId, createInput)
      ).resolves.toEqual({ status: 'not-found' });
      expect(calendarListGetMock).not.toHaveBeenCalled();

      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      calendarListGetMock.mockRejectedValueOnce({
        response: { status: 401 }
      });
      updateOneMock.mockResolvedValue({ acknowledged: true });
      await expect(
        createCalendarEvent(ownerId, connectionId, createInput)
      ).resolves.toEqual({ status: 'reconnect-required' });
      expect(updateOneMock).toHaveBeenCalledWith(
        {
          _id: new Types.ObjectId(connectionId),
          user: new Types.ObjectId(ownerId)
        },
        { $set: { status: 'reconnect_required' } }
      );
    });

    it('patches only supplied fields after checking an updated time range', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsPatchMock.mockResolvedValue({
        data: {
          id: 'event-1',
          summary: 'Rescheduled',
          start: {
            dateTime: '2026-12-18T14:00:00-05:00',
            timeZone: 'America/Toronto'
          },
          end: { dateTime: '2026-12-18T11:00:00-05:00' },
          attendees: [{ email: 'must-not-be-returned@example.test' }]
        }
      });

      const result = await updateCalendarEvent(
        ownerId,
        connectionId,
        'event-1',
        {
          calendarId: 'primary',
          title: 'Rescheduled',
          start: '2026-12-18T10:30:00-05:00',
          timeZone: 'America/Toronto'
        }
      );

      expect(eventsGetMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        eventId: 'event-1',
        fields: 'id,start(dateTime),end(dateTime)'
      });
      expect(eventsPatchMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        eventId: 'event-1',
        requestBody: {
          summary: 'Rescheduled',
          start: {
            dateTime: '2026-12-18T10:30:00-05:00',
            timeZone: 'America/Toronto'
          }
        },
        sendUpdates: 'none',
        fields:
          'id,summary,htmlLink,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone),description,location'
      });
      expect(result).toMatchObject({
        status: 'ok',
        value: { id: 'event-1', summary: 'Rescheduled' }
      });
      expect(JSON.stringify(result)).not.toContain('must-not-be-returned');
    });

    it('rejects inconsistent partial time updates and reports missing events', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsGetMock.mockResolvedValueOnce({
        data: {
          start: { dateTime: '2026-12-18T10:00:00-05:00' },
          end: { dateTime: '2026-12-18T11:00:00-05:00' }
        }
      });
      await expect(
        updateCalendarEvent(ownerId, connectionId, 'event-1', {
          calendarId: 'primary',
          start: '2026-12-18T12:00:00-05:00'
        })
      ).resolves.toEqual({ status: 'invalid-event-time' });
      expect(eventsPatchMock).not.toHaveBeenCalled();

      eventsGetMock.mockRejectedValueOnce({ response: { status: 404 } });
      await expect(
        updateCalendarEvent(ownerId, connectionId, 'missing-event', {
          calendarId: 'primary',
          start: '2026-12-18T10:30:00-05:00'
        })
      ).resolves.toEqual({ status: 'event-not-found' });
    });

    it('maps Google provider failures without exposing provider details', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsInsertMock.mockRejectedValue({
        message: 'private calendar error',
        response: { status: 503 }
      });

      await expect(
        createCalendarEvent(ownerId, connectionId, createInput)
      ).resolves.toEqual({ status: 'provider-failed' });
    });

    it('deletes only an explicit one-off event on an owned writable calendar', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsDeleteMock.mockResolvedValue({});

      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'event-1', 'primary')
      ).resolves.toEqual({ status: 'ok', value: undefined });

      expect(eventsGetMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        eventId: 'event-1',
        fields: 'id,recurrence,recurringEventId'
      });
      expect(eventsDeleteMock).toHaveBeenCalledWith({
        calendarId: 'primary',
        eventId: 'event-1',
        sendUpdates: 'none'
      });
    });

    it('rejects series deletion and does not delete missing or unauthorized events', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      eventsGetMock.mockResolvedValueOnce({
        data: {
          id: 'series-master',
          recurrence: ['RRULE:FREQ=DAILY']
        }
      });

      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'series-master', 'primary')
      ).resolves.toEqual({ status: 'recurring-series' });
      expect(eventsDeleteMock).not.toHaveBeenCalled();

      eventsGetMock.mockRejectedValueOnce({ response: { status: 404 } });
      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'missing-event', 'primary')
      ).resolves.toEqual({ status: 'event-not-found' });

      const noWriteScope = vi.fn().mockResolvedValue(
        storedConnection({ grantedScopes: [] })
      );
      findOneMock.mockReturnValue({ select: noWriteScope });
      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'event-1', 'primary')
      ).resolves.toEqual({ status: 'write-authorization-required' });

      const notOwned = vi.fn().mockResolvedValue(null);
      findOneMock.mockReturnValue({ select: notOwned });
      await expect(
        deleteCalendarEvent(otherUserId, connectionId, 'event-1', 'primary')
      ).resolves.toEqual({ status: 'not-found' });
      expect(eventsDeleteMock).not.toHaveBeenCalled();
    });

    it('maps expired credentials and provider deletion failures safely', async () => {
      const select = vi.fn().mockResolvedValue(storedConnection());
      findOneMock.mockReturnValue({ select });
      updateOneMock.mockResolvedValue({ acknowledged: true });
      eventsGetMock.mockRejectedValueOnce({ response: { status: 401 } });

      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'event-1', 'primary')
      ).resolves.toEqual({ status: 'reconnect-required' });
      expect(updateOneMock).toHaveBeenCalledWith(
        {
          _id: new Types.ObjectId(connectionId),
          user: new Types.ObjectId(ownerId)
        },
        { $set: { status: 'reconnect_required' } }
      );

      eventsGetMock.mockResolvedValueOnce({ data: { id: 'event-1' } });
      eventsDeleteMock.mockRejectedValueOnce({
        message: 'private provider detail',
        response: { status: 503 }
      });
      await expect(
        deleteCalendarEvent(ownerId, connectionId, 'event-1', 'primary')
      ).resolves.toEqual({ status: 'provider-failed' });
    });
  });

  it('marks Calendar authorization for reconnection after provider rejection', async () => {
    const select = vi.fn().mockResolvedValue(storedConnection());
    findOneMock.mockReturnValue({ select });
    calendarListMock.mockRejectedValue({
      response: { status: 401 }
    });
    updateOneMock.mockResolvedValue({ acknowledged: true });

    await expect(
      getAvailableCalendars(ownerId, connectionId)
    ).resolves.toEqual({ status: 'reconnect-required' });
    expect(updateOneMock).toHaveBeenCalledWith(
      {
        _id: new Types.ObjectId(connectionId),
        user: new Types.ObjectId(ownerId)
      },
      { $set: { status: 'reconnect_required' } }
    );
  });

  it('disconnects Calendar locally without revoking or deleting Gmail', async () => {
    deleteOneMock.mockResolvedValue({ deletedCount: 1 });

    await expect(
      disconnectCalendarConnection(ownerId, connectionId)
    ).resolves.toBe(true);

    expect(deleteOneMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(ownerId)
    });
    expect(gmailDeleteMock).not.toHaveBeenCalled();
    expect(calendarListMock).not.toHaveBeenCalled();
  });

  it('does not disconnect a Calendar account owned by another user', async () => {
    deleteOneMock.mockResolvedValue({ deletedCount: 0 });

    await expect(
      disconnectCalendarConnection(otherUserId, connectionId)
    ).resolves.toBe(false);
    expect(deleteOneMock).toHaveBeenCalledWith({
      _id: new Types.ObjectId(connectionId),
      user: new Types.ObjectId(otherUserId)
    });
  });
});
