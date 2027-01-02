import type { GmailWorkerConfig } from '../config/gmailWorker.js';
import type { GmailSyncState } from '../models/GmailConnection.js';
import { monitoringPolicyVersion } from './gmailEligibility.js';

export interface AutomaticRun {
  config: GmailWorkerConfig;
  signal: AbortSignal;
  revision: number;
}

// Used both by ordered discovery and by the atomic claim. A stale batch cannot
// claim work after another instance or a manual sync moved the due time.
export function dueGmailConnections(now: Date) {
  return {
    status: 'connected' as const,
    'monitoringApproval.approvedAt': { $exists: true, $lte: now },
    'monitoringApproval.policyVersion': monitoringPolicyVersion,
    monitoringRevision: { $gte: 1 },
    'syncState.paused': { $ne: true },
    $or: [{ 'syncState.nextRunAt': null }, { 'syncState.nextRunAt': { $lte: now } }],
    $and: [
      { $or: [{ 'senderEmails.0': { $exists: true } }, { 'labelIds.0': { $exists: true } }] },
      { $or: [{ 'syncState.retryAt': null }, { 'syncState.retryAt': { $lte: now } }] },
      { $or: [{ 'syncState.lease': { $exists: false } }, { 'syncState.lease.expiresAt': { $lte: now } }] }
    ]
  };
}

export function nextGmailRun(
  config: GmailWorkerConfig, hasMore: boolean, count: number,
  failure?: GmailSyncState['lastFailure'], retryAt?: Date, now = Date.now(), random = Math.random
) {
  if (failure === 'configuration' || count > config.retryLimit) {
    return { paused: true, retryAt };
  }
  const delay = failure ? Math.min(config.maxBackoffMs, config.backoffMs * 2 ** Math.max(0, count - 1)) :
    hasMore ? config.continuationMs : config.intervalMs;
  const jittered = Math.ceil(delay * (1 + random() * 0.1));
  const scheduled = now + (failure ? Math.min(config.maxBackoffMs, jittered) : jittered);
  return { nextRunAt: new Date(Math.max(scheduled, retryAt?.getTime() ?? 0)), retryAt };
}
