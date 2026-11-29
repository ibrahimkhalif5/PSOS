import type { Request, Response } from 'express';
import { Router } from 'express';
import { logger } from '../lib/logger.js';
import { getDashboardForUser } from '../services/dashboard.js';

export const dashboardRouter = Router();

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

dashboardRouter.get('/api/dashboard/me', async (req, res) => {
  const userId = getAuthenticatedUserId(req, res);
  if (!userId) return;

  try {
    const dashboard = await getDashboardForUser(userId);
    if (!dashboard) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'The current account could not be verified.'
        }
      });
    }
    return res.status(200).json({ data: dashboard });
  } catch {
    logger.error('Dashboard lookup failed');
    return res.status(500).json({
      error: {
        code: 'DASHBOARD_LOOKUP_FAILED',
        message: 'The dashboard could not be retrieved.'
      }
    });
  }
});
