import type { Request, Response } from 'express';
import { Router } from 'express';
import { Types } from 'mongoose';
import { logger } from '../lib/logger.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import {
  authenticateUserWithEmailPassword,
  getAuthenticatedUserProfile
} from '../services/authenticateUser.js';
import { createEmailVerificationChallenge } from '../services/emailVerificationTokens.js';
import { registerUser } from '../services/registerUser.js';
import { requestVerificationEmail } from '../services/requestVerificationEmail.js';
import { verifyEmailToken } from '../services/verifyEmail.js';
import { sendVerificationEmail } from '../services/verificationEmail.js';
import {
  sessionCookieName,
  sessionCookieOptions
} from '../lib/session.js';
import { validateLoginInput } from '../validation/login.js';
import { validateRegistrationInput } from '../validation/registerUser.js';
import { validateResendVerificationInput } from '../validation/resendVerification.js';
import { validateVerifyEmailInput } from '../validation/verifyEmail.js';

export const authRouter = Router();

function regenerateSession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) reject(error);
      else resolve();
    });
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

function destroySession(req: Request): Promise<void> {
  return new Promise((resolve, reject) => {
    req.session.destroy((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function sendUnauthorized(res: Response) {
  return res.status(401).json({
    error: {
      code: 'UNAUTHENTICATED',
      message: 'Authentication is required.'
    }
  });
}

authRouter.post('/api/auth/login', requireAuthorizedOrigin, async (req, res) => {
  const validation = validateLoginInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Email or password is invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await authenticateUserWithEmailPassword(
      validation.value.email,
      validation.value.password
    );

    if (result.status === 'invalid-credentials') {
      return res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Email or password is incorrect.'
        }
      });
    }
    if (result.status === 'email-not-verified') {
      return res.status(403).json({
        error: {
          code: 'EMAIL_NOT_VERIFIED',
          message: 'Verify your email address before signing in.'
        }
      });
    }

    await regenerateSession(req);
    req.session.userId = result.user.id;
    await saveSession(req);

    return res.status(200).json({ data: { user: result.user } });
  } catch {
    logger.error('Login request failed');
    return res.status(500).json({
      error: {
        code: 'LOGIN_FAILED',
        message: 'Login could not be completed.'
      }
    });
  }
});

authRouter.get('/api/auth/me', async (req, res) => {
  if (!req.session.userId) return sendUnauthorized(res);

  try {
    const user = await getAuthenticatedUserProfile(req.session.userId);
    if (!user) {
      await destroySession(req);
      res.clearCookie(sessionCookieName, sessionCookieOptions);
      return sendUnauthorized(res);
    }
    return res.status(200).json({ data: { user } });
  } catch {
    logger.error('Current user request failed');
    return res.status(500).json({
      error: {
        code: 'CURRENT_USER_FAILED',
        message: 'The current user could not be loaded.'
      }
    });
  }
});

authRouter.post(
  '/api/auth/logout',
  requireAuthorizedOrigin,
  async (req, res) => {
    try {
      await destroySession(req);
      res.clearCookie(sessionCookieName, sessionCookieOptions);
      return res.status(204).end();
    } catch {
      res.clearCookie(sessionCookieName, sessionCookieOptions);
      logger.error('Logout request failed');
      return res.status(500).json({
        error: {
          code: 'LOGOUT_FAILED',
          message: 'Logout could not be completed.'
        }
      });
    }
  }
);

authRouter.post('/api/auth/register', async (req, res) => {
  const validation = validateRegistrationInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Registration details are invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await registerUser(validation.value);

    if (result.status === 'policy-configuration-missing') {
      return res.status(503).json({
        error: {
          code: 'REGISTRATION_UNAVAILABLE',
          message: 'Registration is temporarily unavailable.'
        }
      });
    }

    if (result.status === 'duplicate') {
      return res.status(409).json({
        error: {
          code: 'REGISTRATION_CONFLICT',
          message: 'Unable to register using the supplied details.'
        }
      });
    }

    try {
      const challenge = await createEmailVerificationChallenge({
        _id: new Types.ObjectId(result.id),
        emailVerifiedAt: null
      });
      await sendVerificationEmail(result.email, challenge.rawToken);
    } catch {
      logger.error('Registration verification email could not be delivered');
    }

    return res.status(201).json({
      message: 'Account created. Email verification is required before sign-in.',
      data: {
        user: {
          id: result.id,
          email: result.email,
          emailVerified: false
        }
      }
    });
  } catch (error: unknown) {
    logger.error('Registration request failed');
    return res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'The account could not be created.'
      }
    });
  }
});

authRouter.post('/api/auth/resend-verification', async (req, res) => {
  const validation = validateResendVerificationInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Email address is invalid.',
        details: validation.errors
      }
    });
  }

  try {
    await requestVerificationEmail(validation.value.email);
  } catch {
    logger.error('Verification email request could not be completed');
  }

  return res.status(202).json({
    message: 'If the address is eligible, a verification email will be sent shortly.'
  });
});

authRouter.post('/api/auth/verify-email', async (req, res) => {
  const validation = validateVerifyEmailInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Verification token is invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await verifyEmailToken(validation.value.token);
    if (result.status === 'invalid-token') {
      return res.status(400).json({
        error: {
          code: 'INVALID_VERIFICATION_TOKEN',
          message: 'This verification link is invalid, expired, or has already been used.'
        }
      });
    }

    return res.status(200).json({
      message: 'Email verified successfully.',
      data: { emailVerified: true }
    });
  } catch {
    logger.error('Email verification request failed');
    return res.status(500).json({
      error: {
        code: 'EMAIL_VERIFICATION_FAILED',
        message: 'Email verification could not be completed.'
      }
    });
  }
});
