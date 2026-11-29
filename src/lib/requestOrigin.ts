import type { NextFunction, Request, Response } from 'express';
import { getAuthorizedFrontendOrigin } from '../config/env.js';

export function requireAuthorizedOrigin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const origin = req.get('origin');
  const fetchSite = req.get('sec-fetch-site');
  if (
    (origin && origin !== getAuthorizedFrontendOrigin()) ||
    (!origin && fetchSite === 'cross-site')
  ) {
    res.status(403).json({
      error: {
        code: 'ORIGIN_NOT_ALLOWED',
        message: 'Request origin is not allowed.'
      }
    });
    return;
  }
  next();
}
