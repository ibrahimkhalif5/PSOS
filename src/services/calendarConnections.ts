import { google } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import { Types, type HydratedDocument } from 'mongoose';
import {
  CalendarOAuthConfigurationError,
  getCalendarOAuthConfiguration
} from '../config/env.js';
import {
  CalendarConnectionModel,
  type CalendarConnection,
  type CalendarConnectionStatus
} from '../models/CalendarConnection.js';
import {
  decryptGoogleOAuthToken,
  encryptGoogleOAuthToken
} from './gmailTokenEncryption.js';

export interface CalendarConnectionSummary {
  id: string;
  email: string;
  status: CalendarConnectionStatus;
  selectedCalendarIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface AvailableCalendar {
  id: string;
  summary: string;
  primary?: boolean;
  timeZone?: string;
  accessRole?: string;
}

export interface UpcomingCalendarEvent {
  id: string;
  summary?: string;
  status?: string;
  start?: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
  end?: {
    date?: string;
    dateTime?: string;
    timeZone?: string;
  };
}

export interface CalendarEventPageOptions {
  maxResults: number;
  pageToken?: string;
  timeMin?: string;
  timeMax?: string;
}

export interface UpcomingCalendarEventPage {
  events: UpcomingCalendarEvent[];
  nextPageToken?: string;
}

function toSummary(connection: {
  _id: Types.ObjectId;
  email: string;
  status: CalendarConnectionStatus;
  selectedCalendarIds: string[];
  createdAt: Date;
  updatedAt: Date;
}): CalendarConnectionSummary {
  return {
    id: connection._id.toString(),
    email: connection.email,
    status: connection.status,
    selectedCalendarIds: connection.selectedCalendarIds,
    createdAt: connection.createdAt,
    updatedAt: connection.updatedAt
  };
}

export async function saveCalendarAuthorization(
  userId: string,
  email: string,
  tokens: {
    access_token?: string | null;
    refresh_token?: string | null;
    expiry_date?: number | null;
  }
): Promise<CalendarConnectionSummary> {
  if (!Types.ObjectId.isValid(userId) || !tokens.access_token) {
    throw new Error('Calendar authorization result is invalid.');
  }

  const configuration = getCalendarOAuthConfiguration();
  const set: {
    encryptedAccessToken: string;
    accessTokenExpiresAt: Date | null;
    status: 'connected';
    encryptedRefreshToken?: string;
  } = {
    encryptedAccessToken: encryptGoogleOAuthToken(
      tokens.access_token,
      configuration.tokenEncryptionKey
    ),
    accessTokenExpiresAt: tokens.expiry_date
      ? new Date(tokens.expiry_date)
      : null,
    status: 'connected'
  };
  if (tokens.refresh_token) {
    set.encryptedRefreshToken = encryptGoogleOAuthToken(
      tokens.refresh_token,
      configuration.tokenEncryptionKey
    );
  }

  const connection = await CalendarConnectionModel.findOneAndUpdate(
    { user: new Types.ObjectId(userId), email },
    {
      $set: set,
      $setOnInsert: {
        user: new Types.ObjectId(userId),
        email,
        selectedCalendarIds: []
      }
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  );
  if (!connection) throw new Error('Calendar connection could not be saved.');
  return toSummary(connection);
}

export async function listCalendarConnections(
  userId: string
): Promise<CalendarConnectionSummary[]> {
  if (!Types.ObjectId.isValid(userId)) return [];

  const connections = await CalendarConnectionModel.find({
    user: new Types.ObjectId(userId)
  })
    .select('email status selectedCalendarIds createdAt updatedAt')
    .sort({ createdAt: 1 })
    .lean();

  return connections.map((connection) => toSummary(connection));
}

async function findOwnedConnection(
  userId: string,
  connectionId: string
): Promise<HydratedDocument<CalendarConnection> | null> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return null;
  }

  return CalendarConnectionModel.findOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  }).select('+encryptedAccessToken +encryptedRefreshToken');
}

function createCalendarClient(connection: CalendarConnection): {
  oauthClient: OAuth2Client;
  calendar: ReturnType<typeof google.calendar>;
} {
  const configuration = getCalendarOAuthConfiguration();
  const oauthClient = new google.auth.OAuth2(
    configuration.clientId,
    configuration.clientSecret,
    configuration.callbackUrl
  );
  oauthClient.setCredentials({
    access_token: decryptGoogleOAuthToken(
      connection.encryptedAccessToken,
      configuration.tokenEncryptionKey
    ),
    refresh_token: connection.encryptedRefreshToken
      ? decryptGoogleOAuthToken(
          connection.encryptedRefreshToken,
          configuration.tokenEncryptionKey
        )
      : undefined,
    expiry_date: connection.accessTokenExpiresAt?.getTime()
  });
  return {
    oauthClient,
    calendar: google.calendar({ version: 'v3', auth: oauthClient })
  };
}

function isAuthorizationFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    code?: unknown;
    response?: { status?: unknown; data?: { error?: unknown } };
  };
  return (
    value.response?.status === 401 ||
    value.response?.status === 403 ||
    value.code === 'invalid_grant' ||
    value.response?.data?.error === 'invalid_grant'
  );
}

async function markReconnectRequired(
  connection: HydratedDocument<CalendarConnection>
): Promise<void> {
  await CalendarConnectionModel.updateOne(
    { _id: connection._id, user: connection.user },
    { $set: { status: 'reconnect_required' } }
  );
}

export type CalendarReadResult<T> =
  | { status: 'not-found' }
  | { status: 'reconnect-required' }
  | { status: 'calendar-not-available' }
  | { status: 'calendar-not-selected' }
  | { status: 'ok'; value: T };

export type CalendarEventsReadResult =
  | CalendarReadResult<UpcomingCalendarEventPage>
  | { status: 'invalid-page-token' };

function mapCalendarList(
  items: Array<{
    id?: string | null;
    summary?: string | null;
    primary?: boolean | null;
    timeZone?: string | null;
    accessRole?: string | null;
  }> = []
): AvailableCalendar[] {
  return items
    .filter((calendar) => calendar.id && calendar.summary)
    .map((calendar) => ({
      id: calendar.id!,
      summary: calendar.summary!,
      primary: calendar.primary ?? undefined,
      timeZone: calendar.timeZone ?? undefined,
      accessRole: calendar.accessRole ?? undefined
    }));
}

async function fetchAvailableCalendars(
  connection: CalendarConnection
): Promise<AvailableCalendar[]> {
  const { calendar } = createCalendarClient(connection);
  const items: Parameters<typeof mapCalendarList>[0] = [];
  let pageToken: string | undefined;

  do {
    const response = await calendar.calendarList.list({
      maxResults: 250,
      minAccessRole: 'reader',
      showHidden: false,
      ...(pageToken ? { pageToken } : {})
    });
    items.push(...(response.data.items ?? []));
    pageToken = response.data.nextPageToken ?? undefined;
  } while (pageToken);

  return mapCalendarList(items);
}

export async function getAvailableCalendars(
  userId: string,
  connectionId: string
): Promise<CalendarReadResult<AvailableCalendar[]>> {
  const connection = await findOwnedConnection(userId, connectionId);
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }

  try {
    return { status: 'ok', value: await fetchAvailableCalendars(connection) };
  } catch (error) {
    if (isAuthorizationFailure(error)) {
      await markReconnectRequired(connection);
      return { status: 'reconnect-required' };
    }
    if (error instanceof CalendarOAuthConfigurationError) throw error;
    throw new Error('Available calendars could not be retrieved.');
  }
}

export async function getSelectedCalendarIds(
  userId: string,
  connectionId: string
): Promise<CalendarReadResult<string[]>> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return { status: 'not-found' };
  }

  const connection = await CalendarConnectionModel.findOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  }).select('selectedCalendarIds');
  if (!connection) return { status: 'not-found' };
  return { status: 'ok', value: connection.selectedCalendarIds };
}

export async function updateSelectedCalendarIds(
  userId: string,
  connectionId: string,
  calendarIds: string[]
): Promise<CalendarReadResult<string[]>> {
  const connection = await findOwnedConnection(userId, connectionId);
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }

  if (calendarIds.length > 0) {
    try {
      const available = await fetchAvailableCalendars(connection);
      const availableIds = new Set(available.map((calendar) => calendar.id));
      if (calendarIds.some((calendarId) => !availableIds.has(calendarId))) {
        return { status: 'calendar-not-available' };
      }
    } catch (error) {
      if (isAuthorizationFailure(error)) {
        await markReconnectRequired(connection);
        return { status: 'reconnect-required' };
      }
      if (error instanceof CalendarOAuthConfigurationError) throw error;
      throw new Error('Calendar selection could not be validated.');
    }
  }

  await CalendarConnectionModel.updateOne(
    { _id: connection._id, user: connection.user },
    { $set: { selectedCalendarIds: calendarIds } }
  );
  return { status: 'ok', value: calendarIds };
}

export async function getUpcomingCalendarEvents(
  userId: string,
  connectionId: string,
  calendarId: string,
  options: CalendarEventPageOptions
): Promise<CalendarEventsReadResult> {
  const connection = await findOwnedConnection(userId, connectionId);
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }
  if (!connection.selectedCalendarIds.includes(calendarId)) {
    return { status: 'calendar-not-selected' };
  }

  const requestedMaxResults = Number.isFinite(options.maxResults)
    ? Math.trunc(options.maxResults)
    : 10;
  const maxResults = Math.min(Math.max(requestedMaxResults, 1), 100);
  try {
    const { calendar } = createCalendarClient(connection);
    const response = await calendar.events.list({
      calendarId,
      maxResults,
      orderBy: 'startTime',
      singleEvents: true,
      timeMin: options.timeMin ?? new Date().toISOString(),
      ...(options.timeMax ? { timeMax: options.timeMax } : {}),
      ...(options.pageToken ? { pageToken: options.pageToken } : {}),
      fields:
        'nextPageToken,items(id,summary,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone))'
    });
    const events = (response.data.items ?? [])
      .filter((event) => event.id)
      .map((event) => ({
        id: event.id!,
        summary: event.summary ?? undefined,
        status: event.status ?? undefined,
        start: event.start
          ? {
              date: event.start.date ?? undefined,
              dateTime: event.start.dateTime ?? undefined,
              timeZone: event.start.timeZone ?? undefined
            }
          : undefined,
        end: event.end
          ? {
              date: event.end.date ?? undefined,
              dateTime: event.end.dateTime ?? undefined,
              timeZone: event.end.timeZone ?? undefined
            }
          : undefined
      }));
    return {
      status: 'ok',
      value: {
        events,
        ...(response.data.nextPageToken
          ? { nextPageToken: response.data.nextPageToken }
          : {})
      }
    };
  } catch (error) {
    if (isAuthorizationFailure(error)) {
      await markReconnectRequired(connection);
      return { status: 'reconnect-required' };
    }
    if (options.pageToken && isInvalidCalendarPageToken(error)) {
      return { status: 'invalid-page-token' };
    }
    if (error instanceof CalendarOAuthConfigurationError) throw error;
    throw new Error('Upcoming calendar events could not be retrieved.');
  }
}

function isInvalidCalendarPageToken(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const response = (error as { response?: { status?: unknown } }).response;
  return response?.status === 400;
}

export async function disconnectCalendarConnection(
  userId: string,
  connectionId: string
): Promise<boolean> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return false;
  }

  const result = await CalendarConnectionModel.deleteOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  });
  return result.deletedCount === 1;
}
