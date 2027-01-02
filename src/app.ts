import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'node:fs';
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
import { sourcesRouter } from './routes/sources.js';
import { summaryPreferencesRouter } from './routes/summaryPreferences.js';
import { healthRouter } from './routes/health.js';

export const app = express();
const authorizedFrontendOrigin = getAuthorizedFrontendOrigin();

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
const json = express.json({ limit: '1mb' });
app.use((req, res, next) => {
  if (/^\/api\/sources\/upload\/?$/i.test(req.path)) return next();
  return json(req, res, next);
});
app.use(sessionMiddleware);
app.use(
  morgan(config.NODE_ENV === 'production' ? 'combined' : 'dev', {
    skip: (req) =>
      /^\/api\/sources(?:[/?]|$)/i.test(req.originalUrl) ||
      /^\/api\/integrations\/gmail(?:\/|$)/i.test(req.path) ||
      req.path === '/api/integrations/calendar/callback' ||
      req.path === '/api/integrations/calendar/authorize' ||
      /^\/api\/integrations\/calendar\/connections\/[^/]+\/authorize-write$/.test(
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

const frontendDistPath = fileURLToPath(
  new URL('../client/dist/', import.meta.url)
);
const frontendIndexPath = fileURLToPath(
  new URL('../client/dist/index.html', import.meta.url)
);

if (existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistPath));
}

app.use(healthRouter);
app.use(authRouter);
app.use(householdRouter);
app.use(householdInvitationsRouter);
app.use(familyMembersRouter);
app.use('/api/sources', sourcesRouter);
app.use(gmailRouter);
app.use(calendarRouter);
app.use(summaryPreferencesRouter);
app.use(dashboardRouter);

if (existsSync(frontendIndexPath)) {
  app.use((req, res, next) => {
    if (
      req.method !== 'GET' ||
      req.path === '/api' ||
      req.path.startsWith('/api/')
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

app.use((error: Error, req: Request, res: Response, _next: NextFunction) => {
  if (/^\/api\/sources(?:\/|$)/i.test(req.path) &&
      'type' in error && error.type === 'entity.too.large') {
    return res.status(413).json({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'The JSON request exceeds 1 MB.' }
    });
  }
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

  if (/^\/api\/(?:integrations\/gmail|sources)(?:\/|$)/i.test(req.path)) {
    logger.error('Unhandled private request error');
  } else {
    logger.error('Unhandled server error', error.message);
  }
  res.status(500).json({
    error: 'Internal server error'
  });
});
