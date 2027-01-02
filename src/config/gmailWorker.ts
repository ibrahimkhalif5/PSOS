import { gmailSyncLimits } from './gmailSync.js';

export function gmailWorkerConfig(env: NodeJS.ProcessEnv = process.env) {
  const enabled = env.GMAIL_SYNC_WORKER_ENABLED ?? 'false';
  if (!['true', 'false'].includes(enabled)) throw new Error('Invalid GMAIL_SYNC_WORKER_ENABLED.');
  function integer(key: string, fallback: number, min: number, max: number) {
    const raw = env['GMAIL_SYNC_' + key];
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(n) || n < min || n > max) {
      throw new Error('Invalid GMAIL_SYNC_' + key + '.');
    }
    return n;
  }
  const backoffMs = integer('BACKOFF_MS', 60000, 10000, 3600000);
  const intervalMs = integer('INTERVAL_MS', 900000, 60000, 86400000);
  if (enabled === 'true') gmailSyncLimits(env);
  return {
    enabled: enabled === 'true',
    intervalMs,
    tickMs: integer('TICK_MS', 15000, 5000, Math.min(intervalMs, 60000)),
    continuationMs: integer('CONTINUATION_MS', 30000, 10000, intervalMs),
    concurrency: integer('WORKER_CONCURRENCY', 2, 1, 5),
    batchSize: integer('BATCH_SIZE', 8, 1, 50),
    retryLimit: integer('RETRY_LIMIT', 4, 0, 10),
    backoffMs,
    maxBackoffMs: integer('MAX_BACKOFF_MS', 3600000, backoffMs, 86400000),
    leaseGraceMs: integer('LEASE_GRACE_MS', 10000, 1000, 60000),
    lookbackMs: integer('LOOKBACK_MS', 3600000, 60000, 86400000),
    shutdownMs: integer('SHUTDOWN_MS', 5000, 500, 30000)
  };
}

export type GmailWorkerConfig = ReturnType<typeof gmailWorkerConfig>;
