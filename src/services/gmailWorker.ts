import type { GmailWorkerConfig } from '../config/gmailWorker.js';
import { logger } from '../lib/logger.js';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { dueGmailConnections } from './gmailSchedule.js';
import { gmailSynchronization } from './gmailSync.js';

export async function runGmailWorkerBatch(config: GmailWorkerConfig, signal: AbortSignal) {
  const stats = { selected: 0, completed: 0, partial: 0, skipped: 0, failed: 0 };
  if (!config.enabled || signal.aborted) return stats;
  const due = await GmailConnectionModel.find(dueGmailConnections(new Date()))
    .sort({ 'syncState.nextRunAt': 1, _id: 1 })
    .limit(config.batchSize).select('_id user monitoringRevision').lean();
  stats.selected = due.length;
  let next = 0;
  async function consume() {
    while (!signal.aborted && next < due.length) {
      // One slice per connection per pass, even if a mailbox has a backlog.
      const candidate = due[next++];
      const { _id, user, monitoringRevision: revision } = candidate;
      if (!revision) continue;
      try {
        const result = await gmailSynchronization(String(user), String(_id), 'run', { config, signal, revision });
        if (result.status === 'ok') {
          if (result.sync.hasMore) stats.partial++;
          else stats.completed++;
        } else if (result.status === 'owner_required' || result.status === 'disabled' || result.status === 'invalid_scope') {
          // A stale approval must not keep occupying the first position of every batch.
          await GmailConnectionModel.updateOne({
            ...dueGmailConnections(new Date()), _id, user, monitoringRevision: revision
          }, {
            $set: { 'syncState.paused': true }, $unset: { 'syncState.nextRunAt': 1 }
          }, { timestamps: false });
          stats.skipped++;
        } else if (['not_found', 'busy', 'changed'].includes(result.status)) stats.skipped++;
        else stats.failed++;
      } catch {
        // No driver/provider details or connection identifiers in process logs.
        stats.failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(config.concurrency, due.length) }, consume));
  return stats;
}

export function startGmailWorker(config: GmailWorkerConfig) {
  if (!config.enabled) return async () => {};
  const controller = new AbortController();
  let timer: NodeJS.Timeout;
  let active: Promise<void> | undefined;

  function schedule(delay: number) {
    timer = setTimeout(() => {
      active = runGmailWorkerBatch(config, controller.signal)
        .then(stats => {
          if (stats.selected) logger.info('Gmail metadata worker batch', stats);
        })
        .catch(() => { logger.warn('Gmail metadata worker batch failed'); })
        .finally(() => {
          active = undefined;
          if (!controller.signal.aborted) schedule(config.tickMs);
        });
    }, delay + Math.floor(Math.random() * config.tickMs * 0.1));
    timer.unref();
  }
  logger.info('Gmail metadata worker enabled');
  schedule(0);

  return async () => {
    clearTimeout(timer);
    controller.abort();
    if (!active) return;
    let timeout: NodeJS.Timeout | undefined;
    try {
      await Promise.race([active, new Promise<void>(resolve => {
        timeout = setTimeout(() => {
          logger.warn('Gmail metadata worker shutdown deadline reached');
          resolve();
        }, config.shutdownMs);
      })]);
    } finally {
      clearTimeout(timeout);
    }
  };
}
