import type { Request, Response } from 'express';
import { Router } from 'express';
import { logger } from '../lib/logger.js';
import { resolveHouseholdAccess } from '../services/householdAccess.js';
import { createHousehold } from '../services/households.js';
import { validateCreateHouseholdInput } from '../validation/createHousehold.js';

export const householdRouter = Router();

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

householdRouter.post('/api/households', async (req, res) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) return;

  const validation = validateCreateHouseholdInput(req.body);
  if (!validation.success) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Household details are invalid.',
        details: validation.errors
      }
    });
  }

  try {
    const result = await createHousehold(userId, validation.value);
    if (result.status === 'already-exists') {
      return res.status(409).json({
        error: {
          code: 'HOUSEHOLD_ALREADY_EXISTS',
          message: 'This account already has a household.'
        }
      });
    }

    return res.status(201).json({
      data: { household: result.household }
    });
  } catch {
    logger.error('Household creation failed');
    return res.status(500).json({
      error: {
        code: 'HOUSEHOLD_CREATION_FAILED',
        message: 'The household could not be created.'
      }
    });
  }
});

householdRouter.get('/api/households/me', async (req, res) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) return;

  try {
    const access = await resolveHouseholdAccess(userId);
    if (!access) {
      return res.status(404).json({
        error: {
          code: 'HOUSEHOLD_NOT_FOUND',
          message: 'No household is associated with this account.'
        }
      });
    }

    return res.status(200).json({ data: { household: access.household } });
  } catch {
    logger.error('Household lookup failed');
    return res.status(500).json({
      error: {
        code: 'HOUSEHOLD_LOOKUP_FAILED',
        message: 'The household could not be retrieved.'
      }
    });
  }
});
