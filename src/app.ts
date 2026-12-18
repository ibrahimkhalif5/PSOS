import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import {
  config,
  getAuthorizedFrontendOrigin,
  isProduction
} from './config/env.js';
import { logger } from './lib/logger.js';
import { sessionMiddleware } from './lib/session.js';
import { authRouter } from './routes/auth.js';
import { calendarRouter } from './routes/calendar.js';
import { dashboardRouter } from './routes/dashboard.js';
import { familyMembersRouter } from './routes/familyMembers.js';
import { gmailRouter } from './routes/gmail.js';
import { householdInvitationsRouter } from './routes/householdInvitations.js';
import { householdRouter } from './routes/households.js';
import { summaryPreferencesRouter } from './routes/summaryPreferences.js';
import { healthRouter } from './routes/health.js';

export const app = express();
const authorizedFrontendOrigin = getAuthorizedFrontendOrigin();
const frontendDistPath = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../client/dist'
);
const frontendIndexPath = resolve(frontendDistPath, 'index.html');

app.disable('x-powered-by');
app.set('trust proxy', isProduction ? 1 : false);
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'cross-origin' }
  })
);
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || origin === authorizedFrontendOrigin);
    },
    credentials: true
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(sessionMiddleware);
app.use(
  morgan(config.NODE_ENV === 'production' ? 'combined' : 'dev', {
    skip: (req) =>
      req.path === '/api/integrations/gmail/callback' ||
      req.path === '/api/integrations/calendar/callback' ||
      req.path === '/api/integrations/gmail/authorize' ||
      req.path === '/api/integrations/calendar/authorize' ||
      /^\/api\/integrations\/calendar\/connections\/[^/]+\/authorize-write$/.test(
        req.path
      ) ||
      /^\/api\/integrations\/gmail\/connections\/[^/]+\/senders$/.test(
        req.path
      ) ||
      /^\/api\/integrations\/calendar\/connections\/[^/]+\/events(?:\/[^/]+)?$/.test(
        req.path
      ),
    stream: {
      write: (message: string) => logger.info(message.trim())
    }
  })
);

app.use(healthRouter);
app.use(authRouter);
app.use(householdRouter);
app.use(householdInvitationsRouter);
app.use(familyMembersRouter);
app.use(gmailRouter);
app.use(calendarRouter);
app.use(summaryPreferencesRouter);
app.use(dashboardRouter);

if (existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistPath, { index: false }));
  app.use((req, res, next) => {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.path === '/api' ||
      req.path.startsWith('/api/') ||
      !req.accepts('html')
    ) {
      return next();
    }

    res.sendFile(frontendIndexPath, (error) => {
      if (error) next(error);
    });
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((error: Error, _req: Request, res: Response, _next: NextFunction) => {
  if (
    error instanceof SyntaxError &&
    'type' in error &&
    error.type === 'entity.parse.failed'
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Request body must be valid JSON.'
      }
    });
  }

  logger.error('Unhandled server error', error.message);
  res.status(500).json({
    error: 'Internal server error'
  });
});
