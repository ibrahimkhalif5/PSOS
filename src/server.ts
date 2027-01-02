import { app } from './app.js';
import { gmailWorkerConfig } from './config/gmailWorker.js';
import { startGmailWorker } from './services/gmailWorker.js';
import { config, getGmailOAuthConfiguration, validateResendSenderConfiguration } from './config/env.js';
import { logger } from './lib/logger.js';
import { connectMongoDB, disconnectMongoDB } from './lib/mongodb.js';
import { closeSessionStore } from './lib/session.js';
import { getClamAvPort, getUploadConfig } from './config/uploads.js';
import { ClamAvScanner } from './services/clamav.js';
import { SourceFiles } from './services/sourceFiles.js';
import { LocalStorage } from './storage/localStorage.js';
import { S3Storage } from './storage/s3Storage.js';
import { startStorageCleanup } from './services/storageCleanup.js';

const start = async () => {
  validateResendSenderConfiguration();
  const gmailWorker = gmailWorkerConfig();
  if (gmailWorker.enabled) getGmailOAuthConfiguration();
  const uploads = getUploadConfig();
  const storage = !uploads.enabled ? undefined : uploads.provider === 's3'
    ? new S3Storage(uploads.region, uploads.bucket)
    : await LocalStorage.create(uploads.directory).catch(() => {
        throw new Error('Cannot initialize private upload directory.');
      });
  const scanner = new ClamAvScanner(getClamAvPort());
  app.locals.gmailScanner = scanner;
  if (storage) app.locals.sourceFiles = new SourceFiles(storage, scanner);
  await connectMongoDB();
  const stopCleanup = storage && startStorageCleanup(storage);
  const server = app.listen(config.PORT, () => {
    logger.info(`ParentSOS backend listening on port ${config.PORT}`);
  });

  const stopGmailWorker = startGmailWorker(gmailWorker);
  let stopping = false;
  const shutdown = () => {
    if (stopping) return;
    stopping = true;
    const stopped = stopGmailWorker();
    logger.info('Shutting down ParentSOS backend');
    server.close(async () => {
      try {
        await stopped;
        await stopCleanup?.();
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
