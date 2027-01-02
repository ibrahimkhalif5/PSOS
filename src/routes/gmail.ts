import type { Request, Response } from 'express';
import { Router } from 'express';
import { GmailOAuthConfigurationError } from '../config/env.js';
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
  disconnectGmailConnection,
  getGmailLabels,
  getGmailPreferences,
  getGmailSenders,
  listGmailConnections,
  updateGmailPreferences
} from '../services/gmailConnections.js';
import {
  completeGmailAuthorization,
  createGmailAuthorizationUrl
} from '../services/gmailOAuth.js';
import { gmailSynchronization } from '../services/gmailSync.js';
import { getGmailMonitoring, updateGmailMonitoring } from '../services/gmailMonitoring.js';
import {
  getOAuthCallbackFailureDetails,
  getOAuthProviderErrorDetails,
  OAuthCallbackFailure
} from '../services/oauthCallbackFailure.js';
import {
  validateMonitoringInput,
  validateGmailPreferencesInput,
  validateGmailSearchTerm,
  validateGmailSenderSearchInput
} from '../validation/gmailPreferences.js';

const oauthStateLifetimeMs = 10 * 60 * 1_000;

export const gmailRouter = Router();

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
      code: 'GMAIL_INTEGRATION_NOT_CONFIGURED',
      message: 'Gmail integration is not configured.'
    }
  });
}

function sendConnectionNotFound(res: Response) {
  return res.status(404).json({
    error: {
      code: 'GMAIL_CONNECTION_NOT_FOUND',
      message: 'The Gmail connection could not be found.'
    }
  });
}

function sendGmailRateLimited(res: Response) {
  return res.status(429).json({
    error: {
      code: 'GMAIL_RATE_LIMITED',
      message: 'Gmail is temporarily rate-limiting requests. Try again shortly.'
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

gmailRouter.get('/api/integrations/gmail/authorize', async (req, res) => {
  setOAuthPopupResponsePolicy(res);
  const popupId = isValidOAuthPopupId(req.query.popupId)
    ? req.query.popupId
    : undefined;
  if (!isValidUserId(req.session.userId)) {
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'UNAUTHENTICATED',
      401,
      'Authentication is required.',
      popupId
    );
  }

  const state = createOAuthState();
  try {
    const authorizationUrl = createGmailAuthorizationUrl(state);
    req.session.gmailOAuthState = {
      value: state,
      expiresAt: Date.now() + oauthStateLifetimeMs,
      ...(popupId ? { popupId } : {})
    };
    await saveSession(req);
    return res.redirect(302, authorizationUrl);
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) {
      return sendOAuthCallbackFailure(
        res,
        'gmail',
        'connect',
        'GMAIL_INTEGRATION_NOT_CONFIGURED',
        503,
        'Gmail integration is not configured.',
        popupId
      );
    }
    logger.error('Gmail authorization could not be started');
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'GMAIL_AUTHORIZATION_FAILED',
      500,
      'Gmail authorization could not be started.',
      popupId
    );
  }
});

gmailRouter.get('/api/integrations/gmail/callback', async (req, res) => {
  setOAuthPopupResponsePolicy(res);
  res.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer'
  });
  const userId = req.session.userId;
  const savedState = req.session.gmailOAuthState;
  const popupId = isValidOAuthPopupId(savedState?.popupId)
    ? savedState.popupId
    : undefined;
  if (!isValidUserId(userId)) {
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'UNAUTHENTICATED',
      401,
      'Authentication is required.',
      popupId
    );
  }

  const callbackState = req.query.state;
  if (
    !savedState ||
    savedState.expiresAt <= Date.now() ||
    !matchesOAuthState(callbackState, savedState.value)
  ) {
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'INVALID_OAUTH_STATE',
      400,
      'Gmail authorization could not be verified. Start again.',
      popupId
    );
  }

  delete req.session.gmailOAuthState;
  try {
    await saveSession(req);
  } catch {
    if (process.env.NODE_ENV === 'development') {
      logger.error('Gmail authorization state could not be consumed', {
        stage: 'session_state_persistence'
      });
    } else {
      logger.error('Gmail authorization state could not be consumed');
    }
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'GMAIL_SESSION_PERSISTENCE_FAILED',
      500,
      'Gmail authorization could not be completed.',
      popupId
    );
  }

  if (typeof req.query.error === 'string') {
    const failure = getOAuthProviderErrorDetails('gmail', req.query.error);
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      failure.code,
      failure.statusCode,
      failure.code === 'GMAIL_AUTHORIZATION_CANCELLED'
        ? 'Gmail authorization was cancelled.'
        : 'Gmail authorization could not be completed.',
      popupId
    );
  }
  if (typeof req.query.code !== 'string' || !req.query.code) {
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      'GMAIL_AUTHORIZATION_CODE_MISSING',
      400,
      'Google did not return an authorization code.',
      popupId
    );
  }

  try {
    const connection = await completeGmailAuthorization(
      userId,
      req.query.code
    );
    if (!connection) {
      return sendOAuthCallbackFailure(
        res,
        'gmail',
        'connect',
        'GMAIL_OAUTH_FAILED',
        502,
        'Gmail authorization could not be completed.',
        popupId
      );
    }
    return popupId
      ? sendOAuthCallbackSuccess(res, 'gmail', 'connect', popupId)
      : res.status(200).json({ data: { connection } });
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) {
      return sendOAuthCallbackFailure(
        res,
        'gmail',
        'connect',
        'GMAIL_INTEGRATION_NOT_CONFIGURED',
        503,
        'Gmail integration is not configured.',
        popupId
      );
    }
    const failure = getOAuthCallbackFailureDetails('gmail', error);
    if (process.env.NODE_ENV === 'development') {
      const callbackFailure =
        error instanceof OAuthCallbackFailure ? error : undefined;
      logger.error('Gmail authorization callback failed', {
        stage: callbackFailure?.stage ?? 'unclassified',
        code: failure.code,
        ...(callbackFailure?.diagnostic ?? {})
      });
    } else {
      logger.error('Gmail authorization callback failed');
    }
    return sendOAuthCallbackFailure(
      res,
      'gmail',
      'connect',
      failure.code,
      failure.statusCode,
      'Gmail authorization could not be completed.',
      popupId
    );
  }
});

gmailRouter.get('/api/integrations/gmail/connections', async (req, res) => {
  if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);

  try {
    const connections = await listGmailConnections(req.session.userId);
    return res.status(200).json({ data: { connections } });
  } catch {
    logger.error('Gmail connection list request failed');
    return res.status(500).json({
      error: {
        code: 'GMAIL_CONNECTIONS_FAILED',
        message: 'Gmail connections could not be retrieved.'
      }
    });
  }
});

gmailRouter.get(
  '/api/integrations/gmail/connections/:id/senders',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendConnectionNotFound(res);
    }

    const validation = validateGmailSenderSearchInput(req.query);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Sender search parameters are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await getGmailSenders(
        req.session.userId,
        connectionId,
        validation.value
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status === 'reconnect-required') {
        return res.status(409).json({
          error: {
            code: 'GMAIL_RECONNECT_REQUIRED',
            message: 'Reconnect this Gmail account to continue.'
          }
        });
      }
      if (result.status === 'rate-limited') return sendGmailRateLimited(res);
      if (result.status === 'invalid-page-token') {
        return res.status(400).json({
          error: {
            code: 'INVALID_GMAIL_PAGE_TOKEN',
            message: 'The sender search continuation token is invalid.'
          }
        });
      }
      if (result.status === 'provider-error') {
        return res.status(502).json({
          error: {
            code: 'GMAIL_SENDERS_FAILED',
            message: 'Gmail senders could not be retrieved.'
          }
        });
      }
      return res.status(200).json({
        data: {
          senders: result.senders,
          nextPageToken: result.nextPageToken
        }
      });
    } catch (error) {
      if (error instanceof GmailOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Gmail sender search request failed');
      return res.status(500).json({
        error: {
          code: 'GMAIL_SENDERS_FAILED',
          message: 'Gmail senders could not be retrieved.'
        }
      });
    }
  }
);

gmailRouter.get(
  '/api/integrations/gmail/connections/:id/labels',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendConnectionNotFound(res);
    }

    const searchValidation = validateGmailSearchTerm(req.query.search);
    if (!searchValidation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Label search parameters are invalid.',
          details: searchValidation.errors
        }
      });
    }

    try {
      const result = await getGmailLabels(req.session.userId, connectionId);
      if (result.status === 'not-found') {
        return sendConnectionNotFound(res);
      }
      if (result.status === 'reconnect-required') {
        return res.status(409).json({
          error: {
            code: 'GMAIL_RECONNECT_REQUIRED',
            message: 'Reconnect this Gmail account to continue.'
          }
        });
      }
      if (result.status === 'rate-limited') return sendGmailRateLimited(res);
      if (result.status === 'provider-error') {
        return res.status(502).json({
          error: {
            code: 'GMAIL_LABELS_FAILED',
            message: 'Gmail labels could not be retrieved.'
          }
        });
      }
      const search = searchValidation.value.toLowerCase();
      const labels = result.labels.filter((label) =>
        label.name.toLowerCase().includes(search)
      );
      return res.status(200).json({ data: { labels } });
    } catch (error) {
      if (error instanceof GmailOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Gmail labels request failed');
      return res.status(502).json({
        error: {
          code: 'GMAIL_LABELS_FAILED',
          message: 'Gmail labels could not be retrieved.'
        }
      });
    }
  }
);

gmailRouter.get(
  '/api/integrations/gmail/connections/:id/preferences',
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendConnectionNotFound(res);
    }

    try {
      const result = await getGmailPreferences(
        req.session.userId,
        connectionId
      );
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      return res
        .status(200)
        .set('Cache-Control', 'no-store')
        .json({ data: { preferences: result.preferences } });
    } catch {
      logger.error('Gmail preferences request failed');
      return res.status(500).json({
        error: {
          code: 'GMAIL_PREFERENCES_FAILED',
          message: 'Gmail preferences could not be retrieved.'
        }
      });
    }
  }
);

gmailRouter.put(
  '/api/integrations/gmail/connections/:id/preferences',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendConnectionNotFound(res);
    }

    const validation = validateGmailPreferencesInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Gmail preferences are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await updateGmailPreferences(
        req.session.userId,
        connectionId,
        validation.value
      );
      if (result.status !== 'ok') return sendPreferenceFailure(res, result.status);
      return res
        .status(200)
        .set('Cache-Control', 'no-store')
        .json({ data: { preferences: result.preferences } });
    } catch (error) {
      if (error instanceof GmailOAuthConfigurationError) {
        return sendConfigurationUnavailable(res);
      }
      logger.error('Gmail preferences update failed');
      return res.status(500).json({
        error: {
          code: 'GMAIL_PREFERENCES_FAILED',
          message: 'Gmail preferences could not be updated.'
        }
      });
    }
  }
);

const monitoringPath = '/api/integrations/gmail/connections/:id/monitoring';

const preferenceFailures = {
  'not-found': [404, 'GMAIL_CONNECTION_NOT_FOUND', 'The Gmail connection could not be found.'],
  'reconnect-required': [409, 'GMAIL_RECONNECT_REQUIRED', 'Reconnect this Gmail account to continue.'],
  'rate-limited': [429, 'GMAIL_RATE_LIMITED', 'Gmail is temporarily rate-limiting requests. Try again shortly.'],
  'invalid-labels': [400, 'INVALID_GMAIL_LABEL_IDS', 'One or more selected labels do not belong to this Gmail account.'],
  'provider-error': [502, 'GMAIL_LABELS_FAILED', 'Gmail labels could not be verified.'],
  conflict: [400, 'VALIDATION_ERROR', 'A source cannot be both approved and blocked.'],
  stale: [409, 'GMAIL_MONITORING_CHANGED', 'Reload and review the current monitoring settings.'],
  'owner-required': [403, 'HOUSEHOLD_OWNER_REQUIRED', 'Only a household owner can enable monitoring.'],
  'invalid-scope': [400, 'VALIDATION_ERROR', 'Select at least one approved source and resolve invalid preferences.']
} as const;

function sendPreferenceFailure(res: Response, status: keyof typeof preferenceFailures) {
  const [httpStatus, code, message] = preferenceFailures[status];
  return res.status(httpStatus).json({ error: { code, message } });
}

async function monitoringRequest(req: Request, res: Response) {
  res.set('Cache-Control', 'no-store');
  if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
  if (typeof req.params.id !== 'string') return sendConnectionNotFound(res);
  const input = req.method === 'PUT' ? validateMonitoringInput(req.body) : undefined;
  if (input === null) {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid monitoring settings or missing approval.' }
    });
  }
  try {
    const result = input
      ? await updateGmailMonitoring(req.session.userId, req.params.id, input)
      : await getGmailMonitoring(req.session.userId, req.params.id);
    if (result.status !== 'ok') return sendPreferenceFailure(res, result.status);
    return res.status(200).json({ data: { monitoring: result.monitoring } });
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) return sendConfigurationUnavailable(res);
    logger.error('Gmail monitoring request failed');
    return res.status(500).json({
      error: { code: 'GMAIL_MONITORING_FAILED', message: 'Gmail monitoring settings could not be processed.' }
    });
  }
}

gmailRouter.get(monitoringPath, requireAuthorizedOrigin, monitoringRequest);
gmailRouter.put(monitoringPath, requireAuthorizedOrigin, monitoringRequest);

const syncErrors = {
  configuration: [503, 'GMAIL_INTEGRATION_NOT_CONFIGURED', 'Gmail integration requires configuration.'],
  not_found: [404, 'GMAIL_CONNECTION_NOT_FOUND', 'The Gmail connection could not be found.'],
  owner_required: [403, 'HOUSEHOLD_OWNER_REQUIRED', 'Only the household owner can synchronize Gmail.'],
  disabled: [409, 'GMAIL_MONITORING_DISABLED', 'Review and enable Gmail monitoring first.'],
  invalid_scope: [409, 'GMAIL_MONITORING_SCOPE_INVALID', 'Review the selected senders and labels.'],
  changed: [409, 'GMAIL_MONITORING_CHANGED', 'Reload the current Gmail monitoring settings.'],
  busy: [409, 'GMAIL_SYNC_BUSY', 'Synchronization is already running or settings changed.'],
  reconnect_required: [409, 'GMAIL_RECONNECT_REQUIRED', 'Reconnect this Gmail account.'],
  pagination_reset: [409, 'GMAIL_SYNC_PAGE_RESET', 'Retry to resume the current search window.'],
  rate_limited: [429, 'GMAIL_RATE_LIMITED', 'Gmail is temporarily rate-limiting requests. Try again later.'],
  provider_unavailable: [502, 'GMAIL_SYNC_UNAVAILABLE', 'Gmail synchronization is temporarily unavailable.'],
  timeout: [504, 'GMAIL_SYNC_TIMEOUT', 'Synchronization timed out. Retry to resume.'],
  interrupted: [503, 'GMAIL_SYNC_INTERRUPTED', 'Retry to resume synchronization.']
} as const;

async function syncRequest(req: Request, res: Response) {
  if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
  if (typeof req.params.id !== 'string') return sendConnectionNotFound(res);
  if (Object.keys(req.query).length || (req.body !== undefined &&
      (!req.body || typeof req.body !== 'object' || Array.isArray(req.body) || Object.keys(req.body).length))) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'No synchronization parameters are accepted.' } });
  }
  try {
    const result = await gmailSynchronization(req.session.userId, req.params.id, req.method === 'POST' ? 'run' : 'status');
    if (result.status === 'ok') return res.status(200).json({ data: { sync: result.sync } });
    const [httpStatus, code, message] = syncErrors[result.status];
    return res.status(httpStatus).json({ error: { code, message } });
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) return sendConfigurationUnavailable(res);
    logger.error('Gmail synchronization request failed');
    return res.status(500).json({ error: { code: 'GMAIL_SYNC_FAILED', message: 'Synchronization could not be completed.' } });
  }
}

const syncPath = '/api/integrations/gmail/connections/:id/sync';
gmailRouter.use([syncPath, syncPath + '-status'], (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
gmailRouter.post(syncPath, requireAuthorizedOrigin, syncRequest);
gmailRouter.get(syncPath + '-status', requireAuthorizedOrigin, syncRequest);

gmailRouter.delete(
  '/api/integrations/gmail/connections/:id',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!isValidUserId(req.session.userId)) return sendUnauthorized(res);
    const connectionId = req.params.id;
    if (typeof connectionId !== 'string') {
      return sendConnectionNotFound(res);
    }

    try {
      const disconnected = await disconnectGmailConnection(
        req.session.userId,
        connectionId
      );
      if (!disconnected) {
        return sendConnectionNotFound(res);
      }
      return res.status(204).end();
    } catch {
      logger.error('Gmail connection disconnect failed');
      return res.status(500).json({
        error: {
          code: 'GMAIL_DISCONNECT_FAILED',
          message: 'The Gmail connection could not be disconnected.'
        }
      });
    }
  }
);
