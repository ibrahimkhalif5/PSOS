import { randomUUID } from 'node:crypto';
import mongoose, { Types } from 'mongoose';
import { gmailWorkerConfig, type GmailWorkerConfig } from '../config/gmailWorker.js';
import { dueGmailConnections, nextGmailRun, type AutomaticRun } from './gmailSchedule.js';
import { gmailSyncLimits } from '../config/gmailSync.js';
import { GmailConnectionModel, type GmailConnection, type GmailCursor, type GmailSyncState, type SyncCounts } from '../models/GmailConnection.js';
import { HouseholdModel } from '../models/Household.js';
import { ownedGmailFilter } from './gmailConnections.js';
import { DiscoveryFailure, gmailSearches, listParameters, metadataParameters, parseCandidate, providerRead } from './gmailDiscovery.js';
import { activeApproval, gmailScope, isGmailMessageEligible } from './gmailEligibility.js';
import { persistGmailSource } from './gmailSources.js';
import { prepareGmailMessages } from './gmailProvider.js';
import { resolveHouseholdAccess } from './householdAccess.js';
import { lockOwnedHousehold } from './sources.js';

const fields = 'user status reconnectReason senderEmails labelIds blockedSenderEmails blockedLabelIds monitoringRevision monitoringApproval syncState';
const emptyCounts = () => ({ eligible: 0, registered: 0, duplicates: 0 });

function summary(connection: GmailConnection, workerEnabled: boolean) {
  const active = activeApproval(connection);
  const state = active ? connection.syncState : undefined;
  const lease = state?.lease;
  const running = lease && lease.expiresAt.getTime() > Date.now();
  const failure = connection.status === 'reconnect_required' ? connection.reconnectReason :
    lease && !running ? 'interrupted' : state?.lastFailure;
  const status = connection.status !== 'connected' ? 'reconnect_required' :
    !active ? 'disabled' : running ? 'running' : failure ? 'failed' :
      state?.hasMore ? 'partial' : state?.lastSuccessfulAt ? 'complete' : 'idle';
  const counts = (!running && state?.counts) || emptyCounts();
  return {
    status, lastSuccessfulAt: state?.lastSuccessfulAt ?? null,
    eligible: counts.eligible, registered: counts.registered, duplicates: counts.duplicates,
    hasMore: !!active && !!(running || failure || state?.hasMore), failure: running ? null : failure ?? null,
    workerEnabled, trigger: state?.trigger ?? null, paused: state?.paused ?? false,
    failureCount: state?.failureCount ?? 0,
    nextRunAt: workerEnabled && !running ? state?.nextRunAt ?? null : null,
    retryAt: state?.retryAt ?? null
  };
}

export type SyncResult =
  | { status: 'ok'; sync: ReturnType<typeof summary> }
  | { status: 'not_found' | 'owner_required' | 'disabled' | 'busy' | DiscoveryFailure['reason'] };

function windowFor(state: GmailSyncState | undefined, approvedAt: Date, revision: number, now: number, windowMs: number, lookbackMs: number) {
  if (state?.cursor?.revision === revision && state.cursor.from >= approvedAt &&
      state.cursor.until > state.cursor.from && state.cursor.until.getTime() <= now) {
    // Copy only cursor data, never carry a hydrated subdocument into the update.
    const { from, until, backlog, pageToken, queryIndex } = state.cursor;
    return { from, until, backlog, pageToken, queryIndex, revision };
  }
  const overlap = Math.min(lookbackMs, windowMs / 2);
  const start = Math.max(approvedAt.getTime(), (state?.checkpointAt?.getTime() ?? 0) - overlap);
  return { from: new Date(start), until: new Date(Math.min(now, start + windowMs)), revision, backlog: start + windowMs < now, queryIndex: 0 };
}

type Claim = {
  _id: Types.ObjectId; user: Types.ObjectId; status: 'connected'; monitoringRevision: number;
  'monitoringApproval.householdId': Types.ObjectId; 'monitoringApproval.approvedRevision': number;
  'monitoringApproval.policyVersion': string; 'monitoringApproval.approvedBy': Types.ObjectId;
  'syncState.lease.id': string;
};

type Run = { claim: Claim; config: GmailWorkerConfig; trigger: 'manual' | 'automatic' };

function live(claim: Claim) {
  return { ...claim, 'syncState.lease.expiresAt': { $gt: new Date() } };
}

async function checkAccess(claim: Claim, signal: AbortSignal) {
  if (signal.aborted) throw new DiscoveryFailure('timeout');
  if (!await GmailConnectionModel.exists(live(claim)) ||
      !await HouseholdModel.exists({ _id: claim['monitoringApproval.householdId'], ownerUserId: claim.user })) {
    throw new DiscoveryFailure('changed');
  }
  if (signal.aborted) throw new DiscoveryFailure('timeout');
}

async function discover(
  connection: GmailConnection & { _id: Types.ObjectId }, run: Run, cursor: GmailCursor,
  searches: ReturnType<typeof gmailSearches>, counts: SyncCounts, limits: ReturnType<typeof gmailSyncLimits>,
  signal: AbortSignal
) {
  const { claim, trigger } = run;
  const context = {
    connectionId: String(claim._id), householdId: String(claim['monitoringApproval.householdId']),
    ownerUserId: String(claim.user), revision: claim.monitoringRevision,
    approvalRevision: claim['monitoringApproval.approvedRevision'], leaseId: claim['syncState.lease.id']
  };
  const seen = new Set<string>();
  await checkAccess(claim, signal);
  const messages = await prepareGmailMessages(connection, () => live(claim), signal, limits.durationMs);
  const options = { signal, retry: false };
  const limit = Math.min(10, limits.candidates);
  for (let page = 0; page < limits.pages && seen.size < limits.candidates; page++) {
    const search = searches[cursor.queryIndex];
    if (!search) throw new DiscoveryFailure('pagination_reset');
    const params = listParameters(search, cursor, limit, connection.monitoringApproval!.approvedAt);
    const response = await providerRead(signal, async () => {
      await checkAccess(claim, signal);
      return messages.list(params, options);
    }, cursor.pageToken ? 'continuation' : 'list', trigger === 'manual');
    if (!response) throw new DiscoveryFailure('provider_unavailable');
    const { messages: entries = [], nextPageToken } = response.data;
    if (!entries || entries.length > limit) throw new DiscoveryFailure('provider_unavailable');
    const ids: string[] = [];
    for (const { id } of entries) {
      if (!id || !/^[A-Za-z0-9_-]{1,256}$/.test(id)) throw new DiscoveryFailure('provider_unavailable');
      if (!seen.has(id)) ids.push(id);
      seen.add(id);
    }
    for (let offset = 0; offset < ids.length; offset += limits.concurrency) {
      const batch = ids.slice(offset, offset + limits.concurrency);
      const results = await Promise.allSettled(batch.map(async id => {
        const response = await providerRead(signal, async () => {
          await checkAccess(claim, signal);
          return messages.get(metadataParameters(id), options);
        }, 'metadata', trigger === 'manual');
        return response && parseCandidate(id, response.data, cursor);
      }));
      // Revocation takes precedence over every other result, including a transient failure.
      let deferred: DiscoveryFailure | undefined;
      for (const result of results) {
        if (result.status !== 'rejected' || !(result.reason instanceof DiscoveryFailure)) continue;
        if (result.reason.reason === 'reconnect_required') throw result.reason;
        if ((result.reason.retryAt?.getTime() ?? 0) > (deferred?.retryAt?.getTime() ?? 0) ||
            (!deferred && result.reason.reason === 'rate_limited')) deferred = result.reason;
      }
      if (deferred) throw deferred;
      for (const result of results) {
        if (result.status === 'rejected') throw result.reason;
        if (!result.value || !isGmailMessageEligible(connection, context, result.value)) continue;
        if (signal.aborted) throw new DiscoveryFailure('timeout');
        const written = await persistGmailSource(context, result.value);
        if (written.status === 'ineligible') throw new DiscoveryFailure('changed');
        counts.eligible++;
        if (written.status === 'created') counts.registered++;
        else counts.duplicates++;
      }
    }
    // Advance only after every candidate on the page was accounted for.
    if (signal.aborted) throw new DiscoveryFailure('timeout');
    if (nextPageToken) {
      if (nextPageToken === cursor.pageToken || nextPageToken.length > 2048) throw new DiscoveryFailure('pagination_reset');
      cursor.pageToken = nextPageToken;
    } else {
      delete cursor.pageToken;
      cursor.queryIndex++;
      if (cursor.queryIndex === searches.length) return true;
    }
    if (page + 1 === limits.pages || seen.size + limit > limits.candidates) return false;
    // A worker or HTTP process may disappear between pages. Retain the fixed window
    // and the next query/token under the same lease without moving checkpointAt.
    const saved = await recordProgress(run, counts, cursor, 'continue');
    if (saved.status !== 'ok') throw new DiscoveryFailure('changed');
  }
  return false;
}

async function recordProgress(
  run: Run, counts: SyncCounts, cursor: GmailCursor, step: 'continue' | 'partial' | 'complete' | 'shutdown',
  failure?: GmailSyncState['lastFailure'], retryAt?: Date
): Promise<SyncResult> {
  const { claim, config, trigger } = run;
  return mongoose.connection.transaction(async session => {
    const complete = step === 'complete';
    const filter = live(claim);
    const row = await GmailConnectionModel.findOne(filter).select(fields).session(session);
    if (!row || !activeApproval(row) ||
        !await lockOwnedHousehold(String(claim['monitoringApproval.householdId']), String(claim.user), session)) {
      return { status: 'changed' } as const;
    }
    const old = row.syncState;
    const hasMore = !complete || cursor.backlog;
    const prior = old?.failureCount ?? 0;
    // Graceful restarts should never consume a provider retry.
    const failureCount = step === 'continue' || step === 'shutdown' ? prior : failure ? prior + 1 : 0;
    const state: GmailSyncState = {
      ...(step === 'continue' ? { lease: old?.lease, nextRunAt: old?.lease?.expiresAt } :
        nextGmailRun(config, hasMore, failureCount, failure, retryAt)),
      trigger, failureCount, lastFailure: failure, counts, hasMore,
      ...(old?.historyId && { historyId: old.historyId }), cursor: complete ? undefined : cursor,
      checkpointAt: complete ? cursor.until : old?.checkpointAt,
      lastSuccessfulAt: complete ? new Date() : old?.lastSuccessfulAt
    };
    const updated = await GmailConnectionModel.findOneAndUpdate(live(claim), { $set: { syncState: state } },
      { session, returnDocument: 'after', runValidators: true, timestamps: false, projection: fields });
    if (!updated) return { status: 'changed' } as const;
    return failure ? { status: failure } : { status: 'ok', sync: summary(updated, config.enabled) };
  });
}

export async function gmailSynchronization(userId: string, connectionId: string, action: 'run' | 'status', automatic?: AutomaticRun): Promise<SyncResult> {
  const filter = ownedGmailFilter(userId, connectionId);
  if (!filter) return { status: 'not_found' };
  const connection = await GmailConnectionModel.findOne(filter).select(fields);
  if (!connection) return { status: 'not_found' };
  const access = await resolveHouseholdAccess(userId);
  const approval = activeApproval(connection);
  if (access?.role !== 'owner' || (approval && !approval.householdId.equals(access.household.id))) {
    return { status: 'owner_required' };
  }
  const config = automatic?.config ?? gmailWorkerConfig();
  if (action === 'status') return { status: 'ok', sync: summary(connection, config.enabled) };
  if (automatic && (!config.enabled || automatic.signal.aborted || automatic.revision !== connection.monitoringRevision)) {
    return { status: 'changed' };
  }
  if (connection.syncState?.retryAt && connection.syncState.retryAt.getTime() > Date.now()) return { status: 'rate_limited' };
  if (connection.status !== 'connected') return { status: 'reconnect_required' };
  if (!approval || !connection.monitoringRevision) return { status: 'disabled' };
  let searches;
  try {
    searches = gmailSearches(gmailScope(connection));
  } catch (error) {
    if (error instanceof DiscoveryFailure) return { status: error.reason };
    throw error;
  }
  const limits = gmailSyncLimits();
  const now = Date.now();
  const deadline = AbortSignal.timeout(limits.durationMs);
  const signal = automatic ? AbortSignal.any([automatic.signal, deadline]) : deadline;
  const trigger = automatic ? 'automatic' : 'manual';
  const lease = { id: randomUUID(), expiresAt: new Date(now + limits.durationMs + config.leaseGraceMs) };
  const authorized = {
    ...filter, status: 'connected' as const, monitoringRevision: connection.monitoringRevision,
    'monitoringApproval.approvedRevision': approval.approvedRevision,
    'monitoringApproval.policyVersion': approval.policyVersion,
    'monitoringApproval.approvedBy': filter.user, 'monitoringApproval.householdId': approval.householdId
  };
  const claimed = await GmailConnectionModel.findOneAndUpdate({
    ...authorized,
    $and: automatic ? [dueGmailConnections(new Date(now))] : [
      { $or: [{ 'syncState.lease': { $exists: false } }, { 'syncState.lease.expiresAt': { $lte: new Date(now) } }] },
      { $or: [{ 'syncState.retryAt': null }, { 'syncState.retryAt': { $lte: new Date(now) } }] }
    ]
  }, { $set: { 'syncState.lease': lease, 'syncState.nextRunAt': lease.expiresAt, 'syncState.trigger': trigger } }, {
    returnDocument: 'after', timestamps: false, projection: fields + ' encryptedAccessToken encryptedRefreshToken accessTokenExpiresAt'
  });
  if (!claimed) return { status: 'busy' };
  const claim = { ...authorized, 'syncState.lease.id': lease.id };
  const run: Run = { claim, config, trigger };
  const cursor: GmailCursor = windowFor(claimed.syncState, approval.approvedAt, claim.monitoringRevision,
    now, limits.windowMs, config.enabled ? config.lookbackMs : Math.min(60000, limits.windowMs / 10));
  const counts = emptyCounts();
  let complete: boolean;
  try {
    if (cursor.from > cursor.until) throw new DiscoveryFailure('changed');
    complete = Math.ceil(approval.approvedAt.getTime() / 1000) * 1000 >= cursor.until.getTime() ||
      cursor.from.getTime() === cursor.until.getTime() ||
      await discover(claimed, run, cursor, searches, counts, limits, signal);
    if (signal.aborted) throw new DiscoveryFailure('timeout');
  } catch (error) {
    if (!(error instanceof DiscoveryFailure)) {
      await recordProgress(run, counts, cursor, 'partial', 'interrupted');
      throw error;
    }
    const reason = error.reason;
    if (reason === 'reconnect_required') {
      await GmailConnectionModel.updateOne(live(claim), {
        $set: { status: 'reconnect_required', reconnectReason: error.reconnectReason }, $inc: { monitoringRevision: 1 },
        $unset: { monitoringApproval: 1, syncState: 1 }
      });
      return { status: reason };
    }
    if (reason === 'changed' || reason === 'invalid_scope') return { status: reason };
    if (reason === 'pagination_reset') delete cursor.pageToken;
    if (automatic?.signal.aborted && reason === 'timeout') {
      return recordProgress(run, counts, cursor, 'shutdown', 'interrupted');
    }
    return recordProgress(run, counts, cursor, 'partial', reason, error.retryAt);
  }
  return recordProgress(run, counts, cursor, complete ? 'complete' : 'partial');
}
