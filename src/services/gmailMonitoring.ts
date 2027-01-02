import { Types } from 'mongoose';
import { GmailConnectionModel, type GmailConnection } from '../models/GmailConnection.js';
import { validateGmailPreferencesInput, type MonitoringInput } from '../validation/gmailPreferences.js';
import {
  matchRevision, ownedGmailFilter, verifyGmailLabels, type LabelCheckFailure
} from './gmailConnections.js';
import { activeApproval, gmailScope, hasSelections, monitoringPolicyVersion } from './gmailEligibility.js';
import { resolveHouseholdAccess } from './householdAccess.js';

const fields = 'user status senderEmails labelIds blockedSenderEmails blockedLabelIds monitoringRevision monitoringApproval';

function monitoringState(connection: GmailConnection) {
  const approval = activeApproval(connection);
  return {
    enabled: !!approval,
    connectionStatus: connection.status,
    revision: connection.monitoringRevision ?? 0,
    policyVersion: monitoringPolicyVersion,
    approvedAt: approval?.approvedAt ?? null,
    scope: gmailScope(connection)
  };
}

type MonitoringResult =
  | { status: 'ok'; monitoring: ReturnType<typeof monitoringState> }
  | { status: LabelCheckFailure | 'stale' | 'owner-required' | 'invalid-scope' };

export async function getGmailMonitoring(userId: string, connectionId: string): Promise<MonitoringResult> {
  const filter = ownedGmailFilter(userId, connectionId);
  if (!filter) return { status: 'not-found' };
  const connection = await GmailConnectionModel.findOne(filter).select(fields);
  return connection ? { status: 'ok', monitoring: monitoringState(connection) } : { status: 'not-found' };
}

export async function updateGmailMonitoring(
  userId: string, connectionId: string, input: MonitoringInput
): Promise<MonitoringResult> {
  const filter = ownedGmailFilter(userId, connectionId);
  if (!filter) return { status: 'not-found' };
  const options = { returnDocument: 'after' as const, runValidators: true, projection: fields };
  // Disabling never depends on the provider, an existing household or a current revision.
  if (!input.enabled) {
    const disabled = await GmailConnectionModel.findOneAndUpdate(filter, {
      $unset: { monitoringApproval: 1, syncState: 1 }, $inc: { monitoringRevision: 1 }
    }, options);
    return disabled ? { status: 'ok', monitoring: monitoringState(disabled) } : { status: 'not-found' };
  }

  const connection = await GmailConnectionModel.findOne(filter).select(fields);
  if (!connection) return { status: 'not-found' };
  if (connection.status !== 'connected') return { status: 'reconnect-required' };
  if (input.monitoringApproved !== true || input.policyVersion !== monitoringPolicyVersion ||
      input.revision !== (connection.monitoringRevision ?? 0)) return { status: 'stale' };
  const scope = gmailScope(connection);
  if (!hasSelections(scope) || !validateGmailPreferencesInput(scope).success) return { status: 'invalid-scope' };

  const access = await resolveHouseholdAccess(userId);
  if (access?.role !== 'owner') return { status: 'owner-required' };

  // Also check the grant for sender-only activation without reading any messages.
  const failure = await verifyGmailLabels(userId, connectionId, [...scope.labelIds, ...scope.blockedLabelIds]);
  if (failure) return { status: failure };

  const updated = await GmailConnectionModel.findOneAndUpdate(
    { ...filter, status: 'connected', monitoringRevision: matchRevision(input.revision) },
    {
      $inc: { monitoringRevision: 1 },
      $set: { syncState: { failureCount: 0 }, monitoringApproval: {
        ...scope, approvedAt: new Date(), approvedBy: filter.user,
        householdId: new Types.ObjectId(access.household.id),
        policyVersion: monitoringPolicyVersion, approvedRevision: input.revision + 1
      } }
    }, options
  );
  if (!updated) return { status: 'stale' };
  return { status: 'ok', monitoring: monitoringState(updated) };
}
