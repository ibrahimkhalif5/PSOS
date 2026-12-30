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
import { calendarEventsWriteScope } from './calendarScopes.js';
import {
  decryptGoogleOAuthToken,
  encryptGoogleOAuthToken
} from './gmailTokenEncryption.js';
import {
  GoogleOAuthClientRejectedError,
  GoogleOAuthReconnectRequiredError,
  setGoogleOAuthClientCredentials
} from './googleOAuthCredentials.js';
import type {
  CalendarEventCreateInput,
  CalendarEventUpdateInput
} from '../validation/calendarEventWrite.js';

export interface CalendarConnectionSummary {
  id: string;
  email: string;
  status: CalendarConnectionStatus;
  selectedCalendarIds: string[];
  canWriteEvents: boolean;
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

export interface CalendarWrittenEvent {
  id: string;
  summary?: string;
  htmlLink?: string;
  status?: string;
  start?: UpcomingCalendarEvent['start'];
  end?: UpcomingCalendarEvent['end'];
  description?: string;
  location?: string;
}

export type CalendarEventWriteResult<T> =
  | { status: 'not-found' }
  | { status: 'reconnect-required' }
  | { status: 'rate-limited' }
  | { status: 'write-authorization-required' }
  | { status: 'calendar-not-selected' }
  | { status: 'calendar-not-available' }
  | { status: 'calendar-not-editable' }
  | { status: 'event-not-found' }
  | { status: 'recurring-series' }
  | { status: 'invalid-event-time' }
  | { status: 'provider-failed' }
  | { status: 'ok'; value: T };

export type CalendarWriteAuthorizationResult =
  | { status: 'not-found' }
  | { status: 'reconnect-required' }
  | { status: 'already-authorized' }
  | { status: 'ok'; value: { email: string } };

function toSummary(connection: {
  _id: Types.ObjectId;
  email: string;
  status: CalendarConnectionStatus;
  selectedCalendarIds: string[];
  grantedScopes?: string[];
  createdAt: Date;
  updatedAt: Date;
}): CalendarConnectionSummary {
  return {
    id: connection._id.toString(),
    email: connection.email,
    status: connection.status,
    selectedCalendarIds: connection.selectedCalendarIds,
    canWriteEvents:
      connection.status === 'connected' &&
      (connection.grantedScopes ?? []).includes(calendarEventsWriteScope),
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
    scope?: string | null;
  },
  options: { expectedConnectionId?: string } = {}
): Promise<CalendarConnectionSummary | null> {
  if (!Types.ObjectId.isValid(userId) || !tokens.access_token) {
    throw new Error('Calendar authorization result is invalid.');
  }
  if (
    options.expectedConnectionId !== undefined &&
    !Types.ObjectId.isValid(options.expectedConnectionId)
  ) {
    return null;
  }

  const configuration = getCalendarOAuthConfiguration();
  const filter = {
    user: new Types.ObjectId(userId),
    email,
    ...(options.expectedConnectionId
      ? { _id: new Types.ObjectId(options.expectedConnectionId) }
      : {})
  };
  const existingWithoutNewRefreshToken = tokens.refresh_token
    ? null
    : await CalendarConnectionModel.findOne(filter).select(
        '+encryptedRefreshToken'
      );
  const canRefresh =
    Boolean(tokens.refresh_token) ||
    Boolean(existingWithoutNewRefreshToken?.encryptedRefreshToken);
  const set: {
    encryptedAccessToken: string;
    accessTokenExpiresAt: Date | null;
    grantedScopes: string[];
    status: CalendarConnectionStatus;
    encryptedRefreshToken?: string;
  } = {
    encryptedAccessToken: encryptGoogleOAuthToken(
      tokens.access_token,
      configuration.tokenEncryptionKey
    ),
    accessTokenExpiresAt: tokens.expiry_date
      ? new Date(tokens.expiry_date)
      : null,
    grantedScopes: (tokens.scope ?? '')
      .split(/\s+/)
      .filter(Boolean),
    status: canRefresh ? 'connected' : 'reconnect_required'
  };
  if (tokens.refresh_token) {
    set.encryptedRefreshToken = encryptGoogleOAuthToken(
      tokens.refresh_token,
      configuration.tokenEncryptionKey
    );
  }

  const connection = await CalendarConnectionModel.findOneAndUpdate(
    filter,
    {
      $set: set,
      $setOnInsert: {
        user: new Types.ObjectId(userId),
        email,
        selectedCalendarIds: []
      }
    },
    {
      new: true,
      ...(options.expectedConnectionId ? {} : { upsert: true }),
      runValidators: true,
      setDefaultsOnInsert: true
    }
  );
  if (!connection) {
    if (options.expectedConnectionId) return null;
    throw new Error('Calendar connection could not be saved.');
  }
  return toSummary(connection);
}

export async function listCalendarConnections(
  userId: string
): Promise<CalendarConnectionSummary[]> {
  if (!Types.ObjectId.isValid(userId)) return [];

  const connections = await CalendarConnectionModel.find({
    user: new Types.ObjectId(userId)
  })
    .select('email status selectedCalendarIds grantedScopes createdAt updatedAt')
    .sort({ createdAt: 1 })
    .lean();

  return connections.map((connection) => toSummary(connection));
}

export async function getCalendarWriteAuthorizationStatus(
  userId: string,
  connectionId: string
): Promise<CalendarWriteAuthorizationResult> {
  if (
    !Types.ObjectId.isValid(userId) ||
    !Types.ObjectId.isValid(connectionId)
  ) {
    return { status: 'not-found' };
  }

  const connection = await CalendarConnectionModel.findOne({
    _id: new Types.ObjectId(connectionId),
    user: new Types.ObjectId(userId)
  })
    .select('email status grantedScopes')
    .lean()
    .exec();
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }
  if ((connection.grantedScopes ?? []).includes(calendarEventsWriteScope)) {
    return { status: 'already-authorized' };
  }
  return { status: 'ok', value: { email: connection.email } };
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

async function createCalendarClient(
  userId: string,
  connection: HydratedDocument<CalendarConnection>
): Promise<{
  oauthClient: OAuth2Client;
  calendar: ReturnType<typeof google.calendar>;
}> {
  const configuration = getCalendarOAuthConfiguration();
  const oauthClient = new google.auth.OAuth2(
    configuration.clientId,
    configuration.clientSecret,
    configuration.callbackUrl
  );
  const credentialsFrom = (source: CalendarConnection) => ({
    access_token: decryptGoogleOAuthToken(
      source.encryptedAccessToken,
      configuration.tokenEncryptionKey
    ),
    refresh_token: source.encryptedRefreshToken
      ? decryptGoogleOAuthToken(
          source.encryptedRefreshToken,
          configuration.tokenEncryptionKey
        )
      : undefined,
    expiry_date: source.accessTokenExpiresAt?.getTime()
  });
  const connectionId = connection._id.toString();

  try {
    await setGoogleOAuthClientCredentials(
      `calendar:${connectionId}`,
      oauthClient,
      credentialsFrom(connection),
      async () => {
        const latest = await findOwnedConnection(userId, connectionId);
        if (!latest) throw new Error('Calendar connection no longer exists.');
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
          encryptedAccessToken: encryptGoogleOAuthToken(
            credentials.access_token,
            configuration.tokenEncryptionKey
          ),
          accessTokenExpiresAt: credentials.expiry_date
            ? new Date(credentials.expiry_date)
            : null
        };
        if (credentials.refresh_token) {
          set.encryptedRefreshToken = encryptGoogleOAuthToken(
            credentials.refresh_token,
            configuration.tokenEncryptionKey
          );
        }
        const result = await CalendarConnectionModel.updateOne(
          { _id: connection._id, user: connection.user },
          { $set: set }
        );
        if (result.matchedCount === 0) {
          throw new Error('Calendar connection no longer exists.');
        }
      }
    );
  } catch (error) {
    if (error instanceof GoogleOAuthClientRejectedError) {
      throw new CalendarOAuthConfigurationError(
        'Google rejected the configured OAuth client credentials.'
      );
    }
    throw error;
  }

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
    value.code === 'invalid_grant' ||
    value.response?.data?.error === 'invalid_grant' ||
    error instanceof GoogleOAuthReconnectRequiredError
  );
}

const calendarRateLimitReasons = [
  'rateLimitExceeded',
  'userRateLimitExceeded',
  'quotaExceeded',
  'dailyLimitExceeded'
];

function isCalendarRateLimitFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    response?: {
      status?: unknown;
      data?: {
        error?: {
          errors?: Array<{ reason?: unknown }>;
        };
        errors?: Array<{ reason?: unknown }>;
      };
    };
    code?: unknown;
  };
  const reasons = [
    ...(value.response?.data?.errors ?? []),
    ...(value.response?.data?.error?.errors ?? [])
  ]
    .map((item) => item.reason)
    .filter((reason): reason is string => typeof reason === 'string');
  if (
    typeof value.code === 'string' &&
    calendarRateLimitReasons.includes(value.code)
  ) {
    reasons.push(value.code);
  }
  return (
    value.response?.status === 429 ||
    reasons.some((reason) => calendarRateLimitReasons.includes(reason))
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
  | { status: 'rate-limited' }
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
  connection: HydratedDocument<CalendarConnection>
): Promise<AvailableCalendar[]> {
  const { calendar } = await createCalendarClient(connection.user.toString(), connection);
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
    if (isCalendarRateLimitFailure(error)) return { status: 'rate-limited' };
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
      if (isCalendarRateLimitFailure(error)) return { status: 'rate-limited' };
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
    const { calendar } = await createCalendarClient(userId, connection);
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
    if (isCalendarRateLimitFailure(error)) return { status: 'rate-limited' };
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

function getProviderStatus(error: unknown): number | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const response = (error as { response?: { status?: unknown } }).response;
  return typeof response?.status === 'number' ? response.status : undefined;
}

function isAuthenticationFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    code?: unknown;
    response?: { status?: unknown; data?: { error?: unknown } };
  };
  return (
    value.response?.status === 401 ||
    value.code === 'invalid_grant' ||
    value.response?.data?.error === 'invalid_grant' ||
    error instanceof GoogleOAuthReconnectRequiredError
  );
}

function toWrittenEvent(
  event: {
    id?: string | null;
    summary?: string | null;
    htmlLink?: string | null;
    status?: string | null;
    start?: {
      date?: string | null;
      dateTime?: string | null;
      timeZone?: string | null;
    } | null;
    end?: {
      date?: string | null;
      dateTime?: string | null;
      timeZone?: string | null;
    } | null;
    description?: string | null;
    location?: string | null;
  }
): CalendarWrittenEvent | null {
  if (!event.id) return null;
  return {
    id: event.id,
    ...(event.summary == null ? {} : { summary: event.summary }),
    ...(event.htmlLink == null ? {} : { htmlLink: event.htmlLink }),
    ...(event.status == null ? {} : { status: event.status }),
    ...(event.start == null
      ? {}
      : {
          start: {
            date: event.start.date ?? undefined,
            dateTime: event.start.dateTime ?? undefined,
            timeZone: event.start.timeZone ?? undefined
          }
        }),
    ...(event.end == null
      ? {}
      : {
          end: {
            date: event.end.date ?? undefined,
            dateTime: event.end.dateTime ?? undefined,
            timeZone: event.end.timeZone ?? undefined
          }
        }),
    ...(event.description == null ? {} : { description: event.description }),
    ...(event.location == null ? {} : { location: event.location })
  };
}

type WritableCalendarResult =
  | {
      status:
        | 'not-found'
        | 'reconnect-required'
        | 'rate-limited'
        | 'write-authorization-required'
        | 'calendar-not-selected'
        | 'calendar-not-available'
        | 'calendar-not-editable'
        | 'provider-failed';
    }
  | {
      status: 'ok';
      calendar: ReturnType<typeof google.calendar>;
      connection: HydratedDocument<CalendarConnection>;
    };

async function getWritableCalendar(
  userId: string,
  connectionId: string,
  calendarId: string
): Promise<WritableCalendarResult> {
  const connection = await findOwnedConnection(userId, connectionId);
  if (!connection) return { status: 'not-found' };
  if (connection.status === 'reconnect_required') {
    return { status: 'reconnect-required' };
  }
  if (!connection.selectedCalendarIds.includes(calendarId)) {
    return { status: 'calendar-not-selected' };
  }
  if (!(connection.grantedScopes ?? []).includes(calendarEventsWriteScope)) {
    return { status: 'write-authorization-required' };
  }

  try {
    const { calendar } = await createCalendarClient(userId, connection);
    const result = await calendar.calendarList.get({
      calendarId,
      fields: 'id,accessRole'
    });
    if (result.data.accessRole !== 'writer' && result.data.accessRole !== 'owner') {
      return { status: 'calendar-not-editable' };
    }
    return { status: 'ok', calendar, connection };
  } catch (error) {
    if (isCalendarRateLimitFailure(error)) return { status: 'rate-limited' };
    if (isAuthenticationFailure(error)) {
      await markReconnectRequired(connection);
      return { status: 'reconnect-required' };
    }
    if (error instanceof CalendarOAuthConfigurationError) throw error;
    if (getProviderStatus(error) === 403) {
      return { status: 'calendar-not-editable' };
    }
    if (getProviderStatus(error) === 404) {
      return { status: 'calendar-not-available' };
    }
    return { status: 'provider-failed' };
  }
}

async function mapWriteFailure(
  error: unknown,
  connection: HydratedDocument<CalendarConnection>,
  operation: 'create' | 'update' | 'delete'
): Promise<CalendarEventWriteResult<never>> {
  if (isCalendarRateLimitFailure(error)) return { status: 'rate-limited' };
  if (isAuthenticationFailure(error)) {
    await markReconnectRequired(connection);
    return { status: 'reconnect-required' };
  }
  if (error instanceof CalendarOAuthConfigurationError) throw error;
  const status = getProviderStatus(error);
  if (status === 403) return { status: 'calendar-not-editable' };
  if (status === 404) {
    return {
      status:
        operation === 'create' ? 'calendar-not-available' : 'event-not-found'
    };
  }
  return { status: 'provider-failed' };
}

export async function createCalendarEvent(
  userId: string,
  connectionId: string,
  input: CalendarEventCreateInput
): Promise<CalendarEventWriteResult<CalendarWrittenEvent>> {
  const writable = await getWritableCalendar(
    userId,
    connectionId,
    input.calendarId
  );
  if (writable.status !== 'ok') return writable;

  try {
    const response = await writable.calendar.events.insert({
      calendarId: input.calendarId,
      sendUpdates: 'none',
      requestBody: {
        summary: input.title,
        start: { dateTime: input.start, timeZone: input.timeZone },
        end: { dateTime: input.end, timeZone: input.timeZone },
        ...(input.description === undefined
          ? {}
          : { description: input.description }),
        ...(input.location === undefined ? {} : { location: input.location })
      },
      fields:
        'id,summary,htmlLink,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone),description,location'
    });
    const event = toWrittenEvent(response.data);
    return event
      ? { status: 'ok', value: event }
      : { status: 'provider-failed' };
  } catch (error) {
    return await mapWriteFailure(error, writable.connection, 'create');
  }
}

export async function updateCalendarEvent(
  userId: string,
  connectionId: string,
  eventId: string,
  input: CalendarEventUpdateInput
): Promise<CalendarEventWriteResult<CalendarWrittenEvent>> {
  const writable = await getWritableCalendar(
    userId,
    connectionId,
    input.calendarId
  );
  if (writable.status !== 'ok') return writable;

  const { calendar, connection } = writable;
  if (input.start !== undefined || input.end !== undefined) {
    try {
      const current = await calendar.events.get({
        calendarId: input.calendarId,
        eventId,
        fields: 'id,start(dateTime),end(dateTime)'
      });
      const currentStart = current.data.start?.dateTime;
      const currentEnd = current.data.end?.dateTime;
      if (!currentStart || !currentEnd) {
        return { status: 'invalid-event-time' };
      }
      const start = input.start ?? currentStart;
      const end = input.end ?? currentEnd;
      if (
        !Number.isFinite(Date.parse(start)) ||
        !Number.isFinite(Date.parse(end)) ||
        Date.parse(start) >= Date.parse(end)
      ) {
        return { status: 'invalid-event-time' };
      }
    } catch (error) {
      if (isCalendarRateLimitFailure(error)) {
        return { status: 'rate-limited' };
      }
      if (isAuthenticationFailure(error)) {
        await markReconnectRequired(connection);
        return { status: 'reconnect-required' };
      }
      if (error instanceof CalendarOAuthConfigurationError) throw error;
      if (getProviderStatus(error) === 404) {
        return { status: 'event-not-found' };
      }
      if (getProviderStatus(error) === 403) {
        return { status: 'calendar-not-editable' };
      }
      return { status: 'provider-failed' };
    }
  }

  const requestBody: {
    summary?: string;
    start?: { dateTime: string; timeZone?: string };
    end?: { dateTime: string; timeZone?: string };
    description?: string;
    location?: string;
  } = {};
  if (input.title !== undefined) requestBody.summary = input.title;
  if (input.start !== undefined) {
    requestBody.start = {
      dateTime: input.start,
      ...(input.timeZone === undefined ? {} : { timeZone: input.timeZone })
    };
  }
  if (input.end !== undefined) {
    requestBody.end = {
      dateTime: input.end,
      ...(input.timeZone === undefined ? {} : { timeZone: input.timeZone })
    };
  }
  if (input.description !== undefined) {
    requestBody.description = input.description;
  }
  if (input.location !== undefined) requestBody.location = input.location;

  try {
    const response = await calendar.events.patch({
      calendarId: input.calendarId,
      eventId,
      requestBody,
      sendUpdates: 'none',
      fields:
        'id,summary,htmlLink,status,start(date,dateTime,timeZone),end(date,dateTime,timeZone),description,location'
    });
    const event = toWrittenEvent(response.data);
    return event
      ? { status: 'ok', value: event }
      : { status: 'provider-failed' };
  } catch (error) {
    if (isCalendarRateLimitFailure(error)) {
      return { status: 'rate-limited' };
    }
    if (isAuthenticationFailure(error)) {
      await markReconnectRequired(connection);
      return { status: 'reconnect-required' };
    }
    if (error instanceof CalendarOAuthConfigurationError) throw error;
    if (getProviderStatus(error) === 404) {
      return { status: 'event-not-found' };
    }
    if (getProviderStatus(error) === 403) {
      return { status: 'calendar-not-editable' };
    }
    return { status: 'provider-failed' };
  }
}

export async function deleteCalendarEvent(
  userId: string,
  connectionId: string,
  eventId: string,
  calendarId: string
): Promise<CalendarEventWriteResult<undefined>> {
  const writable = await getWritableCalendar(userId, connectionId, calendarId);
  if (writable.status !== 'ok') return writable;

  try {
    const existing = await writable.calendar.events.get({
      calendarId,
      eventId,
      fields: 'id,recurrence,recurringEventId'
    });
    if (
      (existing.data.recurrence?.length ?? 0) > 0 &&
      !existing.data.recurringEventId
    ) {
      return { status: 'recurring-series' };
    }

    await writable.calendar.events.delete({
      calendarId,
      eventId,
      sendUpdates: 'none'
    });
    return { status: 'ok', value: undefined };
  } catch (error) {
    return await mapWriteFailure(error, writable.connection, 'delete');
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
