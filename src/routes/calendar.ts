import type { Request, Response } from 'express';
import { Router } from 'express';
import { CalendarOAuthConfigurationError } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createOAuthState, matchesOAuthState } from '../lib/oauthState.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import {
  disconnectCalendarConnection,
  getAvailableCalendars,
  getSelectedCalendarIds,
  getUpcomingCalendarEvents,
  listCalendarConnections,
  updateSelectedCalendarIds
} from '../services/calendarConnections.js';
import {
  completeCalendarAuthorization,
  createCalendarAuthorizationUrl
} from '../services/calendarOAuth.js';
import { OAuthCallbackFailure } from '../services/oauthCallbackFailure.js';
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

function saveSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.save((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

calendarRouter.get('/api/integrations/calendar/authorize', async (req, res) => {
  if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);

  const state = createOAuthState();
  try {
    const authorizationUrl = createCalendarAuthorizationUrl(state);
    req.session.calendarOAuthState = {
      value: state,
      expiresAt: Date.now() + oauthStateLifetimeMs
    };
    await saveSession(req);
    return res.redirect(302, authorizationUrl);
  } catch (error) {
    if (error instanceof CalendarOAuthConfigurationError) {
      return sendConfigurationUnavailable(res);
    }
    logger.error('Calendar authorization could not be started');
    return res.status(500).json({
      error: {
        code: 'CALENDAR_AUTHORIZATION_FAILED',
        message: 'Calendar authorization could not be started.'
      }
    });
  }
});

calendarRouter.get('/api/integrations/calendar/callback', async (req, res) => {
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer'
  });
  const userId = req.session.userId;
  const savedState = req.session.calendarOAuthState;
  if (!isValidUserId(userId)) return sendUnauthorized(res);

  if (
    !savedState ||
    savedState.expiresAt <= Date.now() ||
    !matchesOAuthState(req.query.state, savedState.value)
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_OAUTH_STATE',
        message:
          'Google Calendar authorization could not be verified. Start again.'
      }
    });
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
    return res.status(500).json({
      error: {
        code: 'CALENDAR_OAUTH_FAILED',
        message: 'Google Calendar authorization could not be completed.'
      }
    });
  }

  if (typeof req.query.error === 'string') {
    return res.status(400).json({
      error: {
        code: 'CALENDAR_AUTHORIZATION_CANCELLED',
        message: 'Google Calendar authorization was cancelled.'
      }
    });
  }
  if (typeof req.query.code !== 'string' || !req.query.code) {
    return res.status(400).json({
      error: {
        code: 'CALENDAR_AUTHORIZATION_CODE_MISSING',
        message: 'Google did not return an authorization code.'
      }
    });
  }

  try {
    const connection = await completeCalendarAuthorization(
      userId,
      req.query.code
    );
    return res.status(200).json({ data: { connection } });
  } catch (error) {
    if (error instanceof CalendarOAuthConfigurationError) {
      return sendConfigurationUnavailable(res);
    }
    if (process.env.NODE_ENV === 'development') {
      const failure =
        error instanceof OAuthCallbackFailure ? error : undefined;
      logger.error('Calendar authorization callback failed', {
        stage: failure?.stage ?? 'unclassified',
        ...(failure?.diagnostic ?? {})
      });
    } else {
      logger.error('Calendar authorization callback failed');
    }
    return res.status(502).json({
      error: {
        code: 'CALENDAR_OAUTH_FAILED',
        message: 'Google Calendar authorization could not be completed.'
      }
    });
  }
});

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
