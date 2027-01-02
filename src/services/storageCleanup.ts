import { randomUUID } from 'node:crypto';
import type { ClientSession, Types } from 'mongoose';
import { logger } from '../lib/logger.js';
import { StorageObjectModel } from '../models/StorageObject.js';
import { SourceModel } from '../models/Source.js';
import { storageTimeout, type FileStorageService } from '../storage/fileStorage.js';

const maxAttempts = 6;

export async function queueHouseholdCleanup(householdId: Types.ObjectId, session: ClientSession) {
  // Keep the existing pending deadline so a PUT already in flight can finish before removal.
  await StorageObjectModel.updateMany({ householdId, state: 'pending' },
    { $set: { state: 'cleanup' } }, { session });
  await StorageObjectModel.updateMany({ householdId, state: { $in: ['attached', 'staged'] } },
    { $set: { state: 'cleanup', dueAt: new Date() } }, { session });
}

// Only reconcile known reservations, never infer ownership by listing a directory or bucket.
export async function reconcileStorage(storage: FileStorageService, now = new Date()) {
  const target = { provider: storage.provider, location: storage.location };
  const due = { ...target, dueAt: { $lte: now } };
  await StorageObjectModel.updateMany({ ...due, state: { $in: ['pending', 'staged'] } },
    { $set: { state: 'cleanup' } });
  // A crashed worker's last lease may have expired without reporting its failure.
  const exhausted = await StorageObjectModel.updateMany({
    ...due, state: 'cleanup', attempts: { $gte: maxAttempts }
  }, { $set: { state: 'failed' }, $unset: { lease: 1 } });
  if (exhausted.modifiedCount) logger.warn('Storage cleanup requires operator review');

  for (let i = 0; i < 20; i++) {
    const lease = randomUUID();
    const job = await StorageObjectModel.findOneAndUpdate({
      ...due, state: 'cleanup', attempts: { $lt: maxAttempts }
    }, {
      $inc: { attempts: 1 }, $set: { lease, dueAt: new Date(Date.now() + 3 * storageTimeout) }
    }, { returnDocument: 'after', sort: { dueAt: 1 } }).lean();
    if (!job) break;
    const owned = { ...target, _id: job._id, state: 'cleanup', lease } as const;
    try {
      if (await SourceModel.exists({ 'attachments.storageKey': job._id })) {
        throw new Error('Storage object still referenced.');
      }
      await storage.delete({ key: job._id, claim: job.claim, version: job.version ?? undefined });
      await StorageObjectModel.deleteOne(owned);
    } catch {
      const failed = job.attempts >= maxAttempts;
      const delay = Math.min(60_000 * 2 ** (job.attempts - 1), 3_600_000);
      await StorageObjectModel.updateOne(owned, {
        $set: { state: failed ? 'failed' : 'cleanup', dueAt: new Date(Date.now() + delay) },
        $unset: { lease: 1 }
      });
      logger.warn(failed ? 'Storage cleanup requires operator review' : 'Storage cleanup deferred');
    }
  }
}

export function startStorageCleanup(storage: FileStorageService) {
  let active: Promise<void> | undefined;
  const tick = () => {
    active ??= reconcileStorage(storage)
      .catch(() => logger.error('Storage reconciliation failed'))
      .finally(() => { active = undefined; });
  };
  const timer = setInterval(tick, 60_000);
  timer.unref();
  tick();
  return async () => {
    clearInterval(timer);
    await active;
  };
}
