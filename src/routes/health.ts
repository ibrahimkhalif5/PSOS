import { Router } from 'express';
import { config } from '../config/env.js';
import { getMongoDBState } from '../lib/mongodb.js';

export const healthRouter = Router();

healthRouter.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'parentsos-backend',
    environment: config.NODE_ENV,
    database: getMongoDBState(),
    timestamp: new Date().toISOString()
  });
});
