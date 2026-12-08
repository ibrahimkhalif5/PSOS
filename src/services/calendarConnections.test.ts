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
  eventsListMock,
  setCredentialsMock,
  gmailDeleteMock
} = vi.hoisted(() => ({
  findOneAndUpdateMock: vi.fn(),
  findMock: vi.fn(),
  findOneMock: vi.fn(),
  updateOneMock: vi.fn(),
  deleteOneMock: vi.fn(),
  calendarListMock: vi.fn(),
  eventsListMock: vi.fn(),
  setCredentialsMock: vi.fn(),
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
      }
    },
    calendar: () => ({
      calendarList: { list: calendarListMock },
      events: { list: eventsListMock }
    })
  }
}));

import {
  disconnectCalendarConnection,
  getAvailableCalendars,
  getSelectedCalendarIds,
  getUpcomingCalendarEvents,
  listCalendarConnections,
  saveCalendarAuthorization,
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
    accessTokenExpiresAt: new Date(),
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
  calendarListMock.mockResolvedValue(availableCalendars());
});

describe('Calendar connection storage and access', () => {
  it('encrypts credentials and preserves existing refresh token and selected calendars', async () => {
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

  it('lists only the signed-in user’s Calendar connections with selected IDs', async () => {
    const connection = storedConnection();
    const lean = vi.fn().mockResolvedValue([connection]);
    const sort = vi.fn().mockReturnValue({ lean });
    const select = vi.fn().mockReturnValue({ sort });
    findMock.mockReturnValue({ select });

    const result = await listCalendarConnections(ownerId);

    expect(findMock).toHaveBeenCalledWith({ user: new Types.ObjectId(ownerId) });
    expect(select).toHaveBeenCalledWith(
      'email status selectedCalendarIds createdAt updatedAt'
    );
    expect(result[0]).toMatchObject({
      id: connectionId,
      email: 'parent@example.com',
      selectedCalendarIds: ['primary'],
      status: 'connected'
    });
    expect(JSON.stringify(result)).not.toContain('calendar-access');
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
