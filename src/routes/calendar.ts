import type { Request, Response } from 'express';
import { Router } from 'express';
import { Types } from 'mongoose';
import { CalendarOAuthConfigurationError } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createOAuthState, matchesOAuthState } from '../lib/oauthState.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import {
  isValidOAuthPopupId,
  sendOAuthCallbackFailure,
  sendOAuthCallbackSuccess,
  setOAuthPopupResponsePolicy
} from '../services/oauthPopupCompletion.js';
import {
  disconnectCalendarConnection,
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarWriteAuthorizationStatus,
  getAvailableCalendars,
  getSelectedCalendarIds,
  getUpcomingCalendarEvents,
  listCalendarConnections,
  updateCalendarEvent,
  updateSelectedCalendarIds
} from '../services/calendarConnections.js';
import {
  completeCalendarAuthorization,
  createCalendarAuthorizationUrl,
  createCalendarWriteAuthorizationUrl
} from '../services/calendarOAuth.js';
import {
  getOAuthCallbackFailureDetails,
  getOAuthProviderErrorDetails,
  OAuthCallbackFailure
} from '../services/oauthCallbackFailure.js';
import {
  validateCalendarEventCreateInput,
  validateCalendarEventDeleteInput,
  validateCalendarEventUpdateInput
} from '../validation/calendarEventWrite.js';
import {
  validateCalendarEventsQuery,
  validateSelectedCalendarsInput
} from '../validation/calendar.js';

const oauthStateLifetimeMs = 10 * 60 * 1_000;

export const calendarRouter = Router();

function isValidUserId(userId: string | undefined): userId is string {
  return Boolean(userId && /^[a-f\d]{24}$/i.test(userId));
}

function sendUnauthorized(res: Response) {
  return res.status(401).json({
    error: {
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.'
    }
  });
}

function sendConfigurationUnavailable(res: Response) {
  return res.status(503).json({
    error: {
      code: 'CALENDAR_INTEGRATION_NOT_CONFIGURED',
      message: 'Google Calendar integration is not configured.'
    }
  });
}

function sendConnectionNotFound(res: Response) {
  return res.status(404).json({
    error: {
      code: 'CALENDAR_CONNECTION_NOT_FOUND',
      message: 'The Calendar connection could not be found.'
    }
  });
}

function sendReconnectRequired(res: Response) {
  return res.status(409).json({
    error: {
      code: 'CALENDAR_RECONNECT_REQUIRED',
      message: 'Reconnect this Google Calendar account to continue.'
    }
  });
}

function sendCalendarRateLimited(res: Response) {
  return res.status(429).json({
    error: {
      code: 'CALENDAR_RATE_LIMITED',
      message: 'Google Calendar is temporarily rate-limiting requests. Try again shortly.'
    }
  });
}

function isValidCalendarEventId(eventId: unknown): eventId is string {
  return (
    typeof eventId === 'string' &&
    Boolean(eventId.trim()) &&
    eventId.length <= 1024 &&
    !/[\u0000-\u001f\u007f/]/.test(eventId)
  );
}

function sendCalendarEventWriteFailure(
  res: Response,
  status:
    | 'not-found'
    | 'reconnect-required'
    | 'rate-limited'
    | 'write-authorization-required'
    | 'calendar-not-selected'
    | 'calendar-not-available'
    | 'calendar-not-editable'
    | 'event-not-found'
    | 'recurring-series'
    | 'invalid-event-time'
    | 'provider-failed',
  operation: 'create' | 'update' | 'delete'
) {
  if (status === 'not-found') return sendConnectionNotFound(res);
  if (status === 'reconnect-required') return sendReconnectRequired(res);
  if (status === 'rate-limited') return sendCalendarRateLimited(res);
  if (status === 'write-authorization-required') {
    return res.status(403).json({
      error: {
        code: 'CALENDAR_WRITE_AUTHORIZATION_REQUIRED',
        message: 'Authorize Google Calendar event writing before this operation.'
      }
    });
  }
  if (status === 'calendar-not-selected') {
    return res.status(404).json({
      error: {
        code: 'CALENDAR_NOT_SELECTED',
        message: 'Select this calendar before writing events.'
      }
    });
  }
  if (status === 'calendar-not-available') {
    return res.status(404).json({
      error: {
        code: 'CALENDAR_NOT_AVAILABLE',
        message: 'The selected calendar is no longer available.'
      }
    });
  }
  if (status === 'calendar-not-editable') {
    return res.status(403).json({
      error: {
        code: 'CALENDAR_NOT_EDITABLE',
        message: 'The connected Google account cannot edit this calendar.'
      }
    });
  }
  if (status === 'event-not-found') {
    return res.status(404).json({
      error: {
        code: 'CALENDAR_EVENT_NOT_FOUND',
        message: 'The event could not be found in the selected calendar.'
      }
    });
  }
  if (status === 'recurring-series') {
    return res.status(409).json({
      error: {
        code: 'CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED',
        message:
          'A recurring event series cannot be deleted here. Delete an individual occurrence instead.'
      }
    });
  }
  if (status === 'invalid-event-time') {
    return res.status(400).json({
      error: {
        code: 'CALENDAR_EVENT_TIME_INVALID',
        message: 'The updated event start and end times are invalid.'
      }
    });
  }
  return res.status(502).json({
    error: {
      code:
        operation === 'create'
          ? 'CALENDAR_EVENT_CREATE_FAILED'
          : operation === 'update'
            ? 'CALENDAR_EVENT_UPDATE_FAILED'
            : 'CALENDAR_EVENT_DELETE_FAILED',
      message:
        operation === 'create'
          ? 'The Google Calendar event could not be created.'
          : operation === 'update'
            ? 'The Google Calendar event could not be updated.'
            : 'The Google Calendar event could not be deleted.'
    }
  });
}

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

calendarRouter.get('/api/integrations/calendar/authorize', async (req, res) => {
  setOAuthPopupResponsePolicy(res);
  const popupId = isValidOAuthPopupId(req.query.popupId)
    ? req.query.popupId
    : undefined;
  if (!isValidUserId(req.session.userId)) {
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      'connect',
      'UNAUTHENTICATED',
      401,
      'Authentication is required.',
      popupId
    );
  }

  const state = createOAuthState();
  try {
    const authorizationUrl = createCalendarAuthorizationUrl(state);
    req.session.calendarOAuthState = {
      value: state,
      expiresAt: Date.now() + oauthStateLifetimeMs,
      ...(popupId ? { popupId } : {})
    };
    await saveSession(req);
    return res.redirect(302, authorizationUrl);
  } catch (error) {
    if (error instanceof CalendarOAuthConfigurationError) {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        'connect',
        'CALENDAR_INTEGRATION_NOT_CONFIGURED',
        503,
        'Google Calendar integration is not configured.',
        popupId
      );
    }
    logger.error('Calendar authorization could not be started');
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      'connect',
      'CALENDAR_AUTHORIZATION_FAILED',
      500,
      'Calendar authorization could not be started.',
      popupId
    );
  }
});

calendarRouter.get(
  '/api/integrations/calendar/connections/:id/authorize-write',
  async (req, res) => {
    setOAuthPopupResponsePolicy(res);
    const popupId = isValidOAuthPopupId(req.query.popupId)
      ? req.query.popupId
      : undefined;
    if (!isValidUserId(req.session.userId)) {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        'write',
        'UNAUTHENTICATED',
        401,
        'Authentication is required.',
        popupId
      );
    }
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        'write',
        'CALENDAR_CONNECTION_NOT_FOUND',
        404,
        'The Calendar connection could not be found.',
        popupId
      );
    }

    try {
      const status = await getCalendarWriteAuthorizationStatus(
        req.session.userId,
        connectionId
      );
      if (status.status === 'not-found') {
        return sendOAuthCallbackFailure(
          res,
          'calendar',
          'write',
          'CALENDAR_CONNECTION_NOT_FOUND',
          404,
          'The Calendar connection could not be found.',
          popupId
        );
      }
      if (status.status === 'reconnect-required') {
        return sendOAuthCallbackFailure(
          res,
          'calendar',
          'write',
          'CALENDAR_RECONNECT_REQUIRED',
          409,
          'Reconnect this Google Calendar account to continue.',
          popupId
        );
      }
      if (status.status === 'already-authorized') {
        return sendOAuthCallbackFailure(
          res,
          'calendar',
          'write',
          'CALENDAR_WRITE_ALREADY_AUTHORIZED',
          409,
          'Google Calendar event writing is already authorized.',
          popupId
        );
      }

      const state = createOAuthState();
      const authorizationUrl = createCalendarWriteAuthorizationUrl(state);
      req.session.calendarOAuthState = {
        value: state,
        expiresAt: Date.now() + oauthStateLifetimeMs,
        intent: 'write',
        connectionId,
        ...(popupId ? { popupId } : {})
      };
      await saveSession(req);
      return res.redirect(302, authorizationUrl);
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendOAuthCallbackFailure(
          res,
          'calendar',
          'write',
          'CALENDAR_INTEGRATION_NOT_CONFIGURED',
          503,
          'Google Calendar integration is not configured.',
          popupId
        );
      }
      logger.error('Calendar write authorization could not be started');
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        'write',
        'CALENDAR_AUTHORIZATION_FAILED',
        500,
        'Calendar write authorization could not be started.',
        popupId
      );
    }
  }
);

calendarRouter.get('/api/integrations/calendar/callback', async (req, res) => {
  setOAuthPopupResponsePolicy(res);
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer'
  });
  const userId = req.session.userId;
  const savedState = req.session.calendarOAuthState;
  const callbackIntent = savedState?.intent === 'write' ? 'write' : 'connect';
  const popupId = isValidOAuthPopupId(savedState?.popupId)
    ? savedState.popupId
    : undefined;
  const writeConnectionId =
    savedState?.intent === 'write' ? savedState.connectionId : undefined;
  if (!isValidUserId(userId)) {
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      'UNAUTHENTICATED',
      401,
      'Authentication is required.',
      popupId
    );
  }
  if (
    !savedState ||
    (savedState.intent === 'write' &&
      (!writeConnectionId || !Types.ObjectId.isValid(writeConnectionId))) ||
    savedState.expiresAt <= Date.now() ||
    !matchesOAuthState(req.query.state, savedState.value)
  ) {
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      'INVALID_OAUTH_STATE',
      400,
      'Google Calendar authorization could not be verified. Start again.',
      popupId
    );
  }

  delete req.session.calendarOAuthState;
  try {
    await saveSession(req);
  } catch {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Calendar authorization state could not be consumed', {
        stage: 'session_state_persistence'
      });
    } else {
      logger.error('Calendar authorization state could not be consumed');
    }
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      'CALENDAR_SESSION_PERSISTENCE_FAILED',
      500,
      'Google Calendar authorization could not be completed.',
      popupId
    );
  }

  if (typeof req.query.error === 'string') {
    const providerFailure = getOAuthProviderErrorDetails(
      'calendar',
      req.query.error
    );
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      writeConnectionId && providerFailure.code === 'CALENDAR_AUTHORIZATION_CANCELLED'
        ? 'CALENDAR_WRITE_AUTHORIZATION_CANCELLED'
        : providerFailure.code,
      providerFailure.statusCode,
      providerFailure.code === 'CALENDAR_AUTHORIZATION_CANCELLED'
        ? writeConnectionId
          ? 'Google Calendar write authorization was cancelled.'
          : 'Google Calendar authorization was cancelled.'
        : 'Google Calendar authorization could not be completed.',
      popupId
    );
  }
  if (typeof req.query.code !== 'string' || !req.query.code) {
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      'CALENDAR_AUTHORIZATION_CODE_MISSING',
      400,
      'Google did not return an authorization code.',
      popupId
    );
  }

  try {
    const connection = writeConnectionId
      ? await completeCalendarAuthorization(userId, req.query.code, {
          expectedConnectionId: writeConnectionId
        })
      : await completeCalendarAuthorization(userId, req.query.code);
    if (!connection) {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        callbackIntent,
        'CALENDAR_CONNECTION_NOT_FOUND',
        404,
        'The Calendar connection could not be found.',
        popupId
      );
    }
    return popupId
      ? sendOAuthCallbackSuccess(res, 'calendar', callbackIntent, popupId)
      : res.status(200).json({ data: { connection } });
  } catch (error) {
    if (error instanceof CalendarOAuthConfigurationError) {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        callbackIntent,
        'CALENDAR_INTEGRATION_NOT_CONFIGURED',
        503,
        'Google Calendar integration is not configured.',
        popupId
      );
    }
    if (
      writeConnectionId &&
      error instanceof OAuthCallbackFailure &&
      error.stage === 'scope_validation'
    ) {
      return sendOAuthCallbackFailure(
        res,
        'calendar',
        'write',
        'CALENDAR_WRITE_SCOPE_MISSING',
        403,
        'Google did not grant event-writing permission. Start authorization again and approve the requested Calendar access.',
        popupId
      );
    }
    const failure = getOAuthCallbackFailureDetails('calendar', error);
    if (process.env.NODE_ENV === 'development') {
      const callbackFailure =
        error instanceof OAuthCallbackFailure ? error : undefined;
      logger.error('Calendar authorization callback failed', {
        stage: callbackFailure?.stage ?? 'unclassified',
        code: failure.code,
        ...(callbackFailure?.diagnostic ?? {})
      });
    } else {
      logger.error('Calendar authorization callback failed');
    }
    return sendOAuthCallbackFailure(
      res,
      'calendar',
      callbackIntent,
      failure.code,
      failure.statusCode,
      'Google Calendar authorization could not be completed.',
      popupId
    );

  }
});

calendarRouter.post(
  '/api/integrations/calendar/connections/:id/events',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);

    const validation = validateCalendarEventCreateInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENT_INVALID',
          message: 'Calendar event details are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await createCalendarEvent(
        req.session.userId,
        connectionId,
        validation.value
      );
      if (result.status !== 'ok') {
        return sendCalendarEventWriteFailure(res, result.status, 'create');
      }
      return res.status(201).json({ data: { event: result.value } });
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Calendar event creation request failed');
      return res.status(502).json({
        error: {
          code: 'CALENDAR_EVENT_CREATE_FAILED',
          message: 'The Google Calendar event could not be created.'
        }
      });
    }
  }
);

calendarRouter.patch(
  '/api/integrations/calendar/connections/:id/events',
  requireAuthorizedOrigin,
  (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    return res.status(400).json({
      error: {
        code: 'CALENDAR_EVENT_ID_REQUIRED',
        message: 'A Google Calendar event ID is required.'
      }
    });
  }
);

calendarRouter.patch(
  '/api/integrations/calendar/connections/:id/events/:eventId',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    const eventId = req.params.eventId;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);
    if (!isValidCalendarEventId(eventId)) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENT_ID_INVALID',
          message: 'A valid Google Calendar event ID is required.'
        }
      });
    }

    const validation = validateCalendarEventUpdateInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENT_INVALID',
          message: 'Calendar event updates are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await updateCalendarEvent(
        req.session.userId,
        connectionId,
        eventId,
        validation.value
      );
      if (result.status !== 'ok') {
        return sendCalendarEventWriteFailure(res, result.status, 'update');
      }
      return res.status(200).json({ data: { event: result.value } });
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Calendar event update request failed');
      return res.status(502).json({
        error: {
          code: 'CALENDAR_EVENT_UPDATE_FAILED',
          message: 'The Google Calendar event could not be updated.'
        }
      });
    }
  }
);

calendarRouter.delete(
  '/api/integrations/calendar/connections/:id/events/:eventId',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    const eventId = req.params.eventId;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);
    if (!isValidCalendarEventId(eventId)) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENT_ID_INVALID',
          message: 'A valid Google Calendar event ID is required.'
        }
      });
    }

    const validation = validateCalendarEventDeleteInput(req.query);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENT_INVALID',
          message: 'Calendar event deletion parameters are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await deleteCalendarEvent(
        req.session.userId,
        connectionId,
        eventId,
        validation.value.calendarId
      );
      if (result.status !== 'ok') {
        return sendCalendarEventWriteFailure(res, result.status, 'delete');
      }
      return res.status(204).end();
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Calendar event deletion request failed');
      return res.status(502).json({
        error: {
          code: 'CALENDAR_EVENT_DELETE_FAILED',
          message: 'The Google Calendar event could not be deleted.'
        }
      });
    }
  }
);

calendarRouter.get(
  '/api/integrations/calendar/connections',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);

    try {
      const connections = await listCalendarConnections(req.session.userId);
      return res.status(200).json({ data: { connections } });
    } catch {
      logger.error('Calendar connection list request failed');
      return res.status(500).json({
        error: {
          code: 'CALENDAR_CONNECTIONS_FAILED',
          message: 'Calendar connections could not be retrieved.'
        }
      });
    }
  }
);

calendarRouter.get(
  '/api/integrations/calendar/connections/:id/calendars',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);

    try {
      const result = await getAvailableCalendars(
        req.session.userId,
        connectionId
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status === 'reconnect-required') {
        return sendReconnectRequired(res);
      }
      if (result.status === 'rate-limited') return sendCalendarRateLimited(res);
      if (result.status !== 'ok') {
        return res.status(500).json({
          error: {
            code: 'CALENDARS_LIST_FAILED',
            message: 'Available calendars could not be retrieved.'
          }
        });
      }
      return res.status(200).json({ data: { calendars: result.value } });
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Calendar list request failed');
      return res.status(502).json({
        error: {
          code: 'CALENDARS_LIST_FAILED',
          message: 'Available calendars could not be retrieved.'
        }
      });
    }
  }
);

calendarRouter.get(
  '/api/integrations/calendar/connections/:id/selected-calendars',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);

    try {
      const result = await getSelectedCalendarIds(
        req.session.userId,
        connectionId
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status !== 'ok') {
        return res.status(500).json({
          error: {
            code: 'CALENDAR_SELECTION_FAILED',
            message: 'Selected calendars could not be retrieved.'
          }
        });
      }
      return res.status(200).json({ data: { calendarIds: result.value } });
    } catch {
      logger.error('Selected calendars request failed');
      return res.status(500).json({
        error: {
          code: 'CALENDAR_SELECTION_FAILED',
          message: 'Selected calendars could not be retrieved.'
        }
      });
    }
  }
);

calendarRouter.put(
  '/api/integrations/calendar/connections/:id/selected-calendars',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);

    const validation = validateSelectedCalendarsInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_SELECTION_INVALID',
          message: 'Calendar selection is invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await updateSelectedCalendarIds(
        req.session.userId,
        connectionId,
        validation.value
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status === 'reconnect-required') {
        return sendReconnectRequired(res);
      }
      if (result.status === 'rate-limited') return sendCalendarRateLimited(res);
      if (result.status === 'calendar-not-available') {
        return res.status(400).json({
          error: {
            code: 'CALENDAR_NOT_AVAILABLE',
            message: 'One or more selected calendars are not available.'
          }
        });
      }
      if (result.status !== 'ok') {
        return res.status(500).json({
          error: {
            code: 'CALENDAR_SELECTION_FAILED',
            message: 'Calendar selection could not be saved.'
          }
        });
      }
      return res.status(200).json({
        data: { calendarIds: result.value }
      });
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Calendar selection update failed');
      return res.status(500).json({
        error: {
          code: 'CALENDAR_SELECTION_FAILED',
          message: 'Calendar selection could not be saved.'
        }
      });
    }
  }
);

calendarRouter.get(
  '/api/integrations/calendar/connections/:id/events',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    const validation = validateCalendarEventsQuery(req.query);
    if (typeof connectionId !== 'string' || !validation.success) {
      return res.status(400).json({
        error: {
          code: 'CALENDAR_EVENTS_INVALID',
          message:
            'Calendar event pagination or date-range parameters are invalid.',
          ...(validation.success ? {} : { details: validation.errors })
        }
      });
    }

    try {
      const { calendarId, ...options } = validation.value;
      const result = await getUpcomingCalendarEvents(
        req.session.userId,
        connectionId,
        calendarId,
        options
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status === 'reconnect-required') {
        return sendReconnectRequired(res);
      }
      if (result.status === 'rate-limited') return sendCalendarRateLimited(res);
      if (
        result.status === 'calendar-not-selected' ||
        result.status === 'calendar-not-available'
      ) {
        return res.status(404).json({
          error: {
            code: 'CALENDAR_NOT_SELECTED',
            message: 'Select this calendar before retrieving its events.'
          }
        });
      }
      if (result.status === 'invalid-page-token') {
        return res.status(400).json({
          error: {
            code: 'CALENDAR_PAGE_TOKEN_INVALID',
            message:
              'The Calendar continuation token is invalid; request the first page again.'
          }
        });
      }
      if (result.status !== 'ok') {
        return res.status(502).json({
          error: {
            code: 'CALENDAR_EVENTS_FAILED',
            message: 'Upcoming events could not be retrieved.'
          }
        });
      }
      return res.status(200).json({
        data: {
          events: result.value.events,
          ...(result.value.nextPageToken
            ? { nextPageToken: result.value.nextPageToken }
            : {})
        }
      });
    } catch (error) {
      if (error instanceof CalendarOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Upcoming calendar events request failed');
      return res.status(502).json({
        error: {
          code: 'CALENDAR_EVENTS_FAILED',
          message: 'Upcoming events could not be retrieved.'
        }
      });
    }
  }
);

calendarRouter.delete(
  '/api/integrations/calendar/connections/:id',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') return sendConnectionNotFound(res);

    try {
      const disconnected = await disconnectCalendarConnection(
        req.session.userId,
        connectionId
      );
      if (!disconnected) return sendConnectionNotFound(res);
      return res.status(204).end();
    } catch {
      logger.error('Calendar connection disconnect failed');
      return res.status(500).json({
        error: {
          code: 'CALENDAR_DISCONNECT_FAILED',
          message: 'The Calendar connection could not be disconnected.'
        }
      });
    }
  }
);
