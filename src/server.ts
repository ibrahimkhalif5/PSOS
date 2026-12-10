import { app } from './app.js';
import {
  config,
  validatePasswordResetEmailConfiguration,
  validateResendSenderConfiguration
} from './config/env.js';
import { logger } from './lib/logger.js';
import { connectMongoDB, disconnectMongoDB } from './lib/mongodb.js';
import { closeSessionStore } from './lib/session.js';

const start = async () => {
  validateResendSenderConfiguration();
  validatePasswordResetEmailConfiguration();
  await connectMongoDB();
  const server = app.listen(config.PORT, () => {
    logger.info(`ParentSOS backend running on http://localhost:${config.PORT}`);
  });

  const shutdown = () => {
    logger.info('Shutting down ParentSOS backend');
    server.close(async () => {
      try {
        await closeSessionStore();
        await disconnectMongoDB();
        process.exit(0);
      } catch {
        logger.error('Failed to close database connections');
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
};

start().catch((error: unknown) => {
  logger.error('Failed to start ParentSOS backend', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
