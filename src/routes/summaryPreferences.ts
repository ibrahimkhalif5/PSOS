import type { Request, Response } from 'express';
import { Router } from 'express';
import { logger } from '../lib/logger.js';
import { requireAuthorizedOrigin } from '../lib/requestOrigin.js';
import {
  getSummaryPreferences,
  updateSummaryPreferences
} from '../services/summaryPreferences.js';
import { validateSummaryPreferencesInput } from '../validation/summaryPreferences.js';

export const summaryPreferencesRouter = Router();

function getAuthenticatedUserId(
  req: Request,
  res: Response
): string | null {
  const userId = req.session.userId;
  if (!userId || !/^[a-f\d]{24}$/i.test(userId)) {
    res.status(401).json({
      error: {
        code: 'UNAUTHENTICATED',
        message: 'Authentication is required.'
      }
    });
    return null;
  }
  return userId;
}

summaryPreferencesRouter.get('/api/summary-preferences/me', async (req, res) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) return;

  try {
    const summaryPreferences = await getSummaryPreferences(userId);
    return res.status(200).json({ data: summaryPreferences });
  } catch {
    logger.error('Summary preferences lookup failed');
    return res.status(500).json({
      error: {
        code: 'SUMMARY_PREFERENCES_LOOKUP_FAILED',
        message: 'Summary preferences could not be retrieved.'
      }
    });
  }
});

summaryPreferencesRouter.put(
  '/api/summary-preferences/me',
  requireAuthorizedOrigin,
  async (req, res) => {
    const userId = getAuthenticatedUserId(req, res);
    if (!userId) return;

    const validation = validateSummaryPreferencesInput(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Summary preferences are invalid.',
          details: validation.errors
        }
      });
    }

    try {
      const summaryPreferences = await updateSummaryPreferences(
        userId,
        validation.value
      );
      return res.status(200).json({ data: summaryPreferences });
    } catch {
      logger.error('Summary preferences update failed');
      return res.status(500).json({
        error: {
          code: 'SUMMARY_PREFERENCES_UPDATE_FAILED',
          message: 'Summary preferences could not be saved.'
        }
      });
    }
  }
);
