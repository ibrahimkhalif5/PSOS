import type { Request, Response } from 'express';
import { Router } from 'express';
import { Types } from 'mongoose';
import { logger } from '../lib/logger.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import {
  authenticateUserWithEmailPassword,
  getAuthenticatedUserProfile,
  updateAuthenticatedUserProfile
} from '../services/authenticateUser.js';
import { authenticateWithGoogle } from '../services/googleIdentity.js';
import { createEmailVerificationChallenge } from '../services/emailVerificationTokens.js';
import { registerUser } from '../services/registerUser.js';
import { requestVerificationEmail } from '../services/requestVerificationEmail.js';
import { verifyEmailToken } from '../services/verifyEmail.js';
import { sendVerificationEmail } from '../services/verificationEmail.js';
import {
  completePasswordReset,
  requestPasswordReset
} from '../services/passwordReset.js';
import {
  accountDeletionRateLimiter,
  passwordResetRateLimiter
} from '../lib/passwordResetRateLimit.js';
import {
  sessionCookieName,
  sessionCookieOptions
} from '../lib/session.js';
import { validateLoginInput } from '../validation/login.js';
import {
  validatePasswordResetCompletionInput,
  validatePasswordResetRequestInput
} from '../validation/passwordReset.js';
import { validateProfileUpdateInput } from '../validation/profileUpdate.js';
import { validateRegistrationInput } from '../validation/registerUser.js';
import { validateResendVerificationInput } from '../validation/resendVerification.js';
import { validateVerifyEmailInput } from '../validation/verifyEmail.js';
import { validateGoogleSignInInput } from '../validation/googleSignIn.js';
import {
  requestAccountDeletion
} from '../services/accountDeletion.js';
import { validateAccountDeletionRequestInput } from '../validation/accountDeletion.js';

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

function sendPasswordResetRateLimited(res: Response) {
  return res.status(429).json({
    error: {
      code: 'PASSWORD_RESET_RATE_LIMITED',
      message: 'Too many password reset requests. Try again later.'
    }
  });
}

authRouter.post('/api/auth/forgot-password', async (req, res) => {
  if (!passwordResetRateLimiter.consume(`forgot:${req.ip}`)) {
    return sendPasswordResetRateLimited(res);
  }

  const validation = validatePasswordResetRequestInput(req.body);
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
    await requestPasswordReset(validation.value.email);
  } catch {
    logger.error('Password reset request could not be completed');
  }

  return res.status(202).json({
    message:
      'If an account exists for that email, a password reset link will be sent shortly.'
  });
});

authRouter.post('/api/auth/reset-password', async (req, res) => {
  if (!passwordResetRateLimiter.consume(`reset:${req.ip}`)) {
    return sendPasswordResetRateLimited(res);
  }

  const validation = validatePasswordResetCompletionInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Password reset details are invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await completePasswordReset(
      validation.value.token,
      validation.value.newPassword
    );
    if (result.status === 'invalid-token') {
      return res.status(400).json({
        error: {
          code: 'INVALID_PASSWORD_RESET_TOKEN',
          message:
            'This password reset link is invalid, expired, or has already been used.'
        }
      });
    }

    return res.status(200).json({
      message: 'Password has been reset successfully.'
    });
  } catch {
    logger.error('Password reset completion failed');
    return res.status(500).json({
      error: {
        code: 'PASSWORD_RESET_FAILED',
        message: 'Password reset could not be completed.'
      }
    });
  }
});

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

authRouter.post('/api/auth/google', requireAuthorizedOrigin, async (req, res) => {
  const validation = validateGoogleSignInInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Google sign-in details are invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await authenticateWithGoogle(validation.value);
    if (result.status === 'invalid-credential') {
      return res.status(401).json({
        error: {
          code: 'GOOGLE_CREDENTIAL_INVALID',
          message: 'The Google credential is invalid or expired.'
        }
      });
    }
    if (result.status === 'consent-required') {
      return res.status(400).json({
        error: {
          code: 'GOOGLE_REGISTRATION_CONSENT_REQUIRED',
          message: 'Confirm the age and legal terms to create an account.'
        }
      });
    }
    if (result.status === 'account-conflict') {
      return res.status(409).json({
        error: {
          code: 'GOOGLE_ACCOUNT_CONFLICT',
          message:
            'This email is already associated with another account. Sign in with that account; account linking is not available.'
        }
      });
    }
    if (result.status === 'profile-incomplete') {
      return res.status(400).json({
        error: {
          code: 'GOOGLE_PROFILE_INCOMPLETE',
          message: 'The Google account must provide a first name.'
        }
      });
    }
    if (result.status === 'configuration-mismatch') {
      return res.status(503).json({
        error: {
          code: 'GOOGLE_SIGN_IN_CONFIGURATION',
          message: 'Google sign-in is not configured correctly. Please contact support.'
        }
      });
    }
    if (
      result.status === 'configuration-missing' ||
      result.status === 'verification-unavailable' ||
      result.status === 'policy-configuration-missing'
    ) {
      return res.status(503).json({
        error: {
          code: 'GOOGLE_SIGN_IN_UNAVAILABLE',
          message: 'Google sign-in is temporarily unavailable.'
        }
      });
    }

    await regenerateSession(req);
    req.session.userId = result.user.id;
    req.session.googleAuthentication = {
      userId: result.user.id,
      authenticatedAt: Date.now()
    };
    await saveSession(req);

    return res.status(200).json({
      data: {
        user: result.user,
        isNewUser: result.isNewUser
      }
    });
  } catch {
    logger.error('Google sign-in request failed');
    return res.status(500).json({
      error: {
        code: 'GOOGLE_SIGN_IN_FAILED',
        message: 'Google sign-in could not be completed.'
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
  '/api/auth/account-deletion',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!req.session.userId) return sendUnauthorized(res);
    if (!accountDeletionRateLimiter.consume(req.session.userId)) {
      return res.status(429).json({
        error: {
          code: 'ACCOUNT_DELETION_RATE_LIMITED',
          message: 'Too many account deletion requests. Try again later.'
        }
      });
    }

    const validation = validateAccountDeletionRequestInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Account deletion request details are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const result = await requestAccountDeletion(
        req.session.userId,
        validation.value,
        req.session.googleAuthentication
      );
      if (result.status === 'google-reauthentication-required') {
        return res.status(403).json({
          error: {
            code: 'GOOGLE_REAUTHENTICATION_REQUIRED',
            message: 'Sign in again with the same Google account before deleting your account.'
          }
        });
      }
      if (result.status === 'reauthentication-required') {
        return res.status(403).json({
          error: {
            code: 'RECENT_AUTHENTICATION_REQUIRED',
            message:
              'Verify your password or sign in again before requesting deletion.'
          }
        });
      }
      if (result.status === 'invalid-credentials') {
        return res.status(401).json({
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'The current password is incorrect.'
          }
        });
      }
      if (result.status === 'household-owner-required') {
        return res.status(403).json({
          error: {
            code: 'HOUSEHOLD_OWNER_REQUIRED',
            message: 'Only the primary household owner may request household deletion.'
          }
        });
      }
      if (result.status === 'coparent-account') {
        return res.status(403).json({
          error: {
            code: 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED',
            message:
              'Leave the shared household or contact its owner before deleting this account.'
          }
        });
      }
      if (result.status === 'shared-household') {
        return res.status(409).json({
          error: {
            code: 'SHARED_HOUSEHOLD_DELETION_BLOCKED',
            message:
              'This account owns a household with another adult. Shared-household deletion is not supported.'
          }
        });
      }

      try {
        await destroySession(req);
      } catch {
        logger.error('Account deletion completed but session destroy failed');
      }
      res.clearCookie(sessionCookieName, sessionCookieOptions);
      return res.status(200).json({
        data: {
          deletionCompleted: true,
          alreadyDeleted: result.status === 'already-deleted'
        }
      });
    } catch {
      logger.error('Account deletion failed');
      return res.status(500).json({
        error: {
          code: 'ACCOUNT_DELETION_FAILED',
          message: 'The account could not be deleted.'
        }
      });
    }
  }
);

authRouter.patch(
  '/api/auth/me',
  requireAuthorizedOrigin,
  async (req, res) => {
    if (!req.session.userId) return sendUnauthorized(res);

    const validation = validateProfileUpdateInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Profile updates are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const user = await updateAuthenticatedUserProfile(
        req.session.userId,
        validation.value
      );
      if (!user) {
        await destroySession(req);
        res.clearCookie(sessionCookieName, sessionCookieOptions);
        return sendUnauthorized(res);
      }
      return res.status(200).json({ data: { user } });
    } catch {
      logger.error('Profile update request failed');
      return res.status(500).json({
        error: {
          code: 'PROFILE_UPDATE_FAILED',
          message: 'The profile could not be updated.'
        }
      });
    }
  }
);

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
