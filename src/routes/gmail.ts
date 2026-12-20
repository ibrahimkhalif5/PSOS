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
import {
  getOAuthCallbackFailureDetails,
  getOAuthProviderErrorDetails,
  OAuthCallbackFailure
} from '../services/oauthCallbackFailure.js';
import {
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
        popupId
      );
    }
    return sendOAuthCallbackSuccess(res, 'gmail', 'connect', popupId);
  } catch (error) {
    if (error instanceof GmailOAuthConfigurationError) {
      return sendOAuthCallbackFailure(
        res,
        'gmail',
        'connect',
        'GMAIL_INTEGRATION_NOT_CONFIGURED',
        503,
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
      if (result.status === 'not-found') return sendConnectionNotFound(res);
      if (result.status === 'reconnect-required') {
        return res.status(409).json({
          error: {
            code: 'GMAIL_RECONNECT_REQUIRED',
            message: 'Reconnect this Gmail account before selecting labels.'
          }
        });
      }
      if (result.status === 'rate-limited') return sendGmailRateLimited(res);
      if (result.status === 'invalid-labels') {
        return res.status(400).json({
          error: {
            code: 'INVALID_GMAIL_LABEL_IDS',
            message: 'One or more selected labels do not belong to this Gmail account.'
          }
        });
      }
      if (result.status === 'provider-error') {
        return res.status(502).json({
          error: {
            code: 'GMAIL_LABELS_FAILED',
            message: 'Gmail labels could not be verified.'
          }
        });
      }
      return res
        .status(200)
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
