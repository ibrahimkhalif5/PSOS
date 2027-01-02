import { type Types } from 'mongoose';
import { gmailMailboxKey } from '../lib/gmailIdentity.js';
import { GmailConnectionModel, type GmailConnection } from '../models/GmailConnection.js';
import type { GmailProvenance } from '../models/GmailSource.js';
import { activeApproval } from './gmailEligibility.js';

export type SourceOwner = { userId: string; householdId: string };
export const accessFields = 'user email status senderEmails labelIds blockedSenderEmails blockedLabelIds monitoringRevision monitoringApproval';

function scopeFor(owner: SourceOwner, connection: GmailConnection & { _id: Types.ObjectId }) {
  const approval = activeApproval(connection);
  if (!approval?.householdId.equals(owner.householdId) || !connection.user.equals(owner.userId)) return null;
  return {
    'gmail.connectionId': connection._id,
    'gmail.mailboxKey': gmailMailboxKey(owner.userId, connection.email),
    'gmail.approvalRevision': approval.approvedRevision,
    'gmail.monitoringRevision': connection.monitoringRevision,
    'gmail.receivedAt': { $gte: approval.approvedAt }
  };
}

// Restrict the database query before applying the normal household pagination cursor.
export async function gmailVisibility(owner: SourceOwner) {
  const connections = await GmailConnectionModel.find({
    user: owner.userId, status: 'connected', 'monitoringApproval.householdId': owner.householdId
  }).select(accessFields).lean();
  return connections.flatMap(connection => {
    const scope = scopeFor(owner, connection);
    return scope ? [{ kind: 'gmail_email' as const, createdByUserId: owner.userId, ...scope }] : [];
  });
}

export function authorizedSource(owner: SourceOwner, connection: GmailConnection & { _id: Types.ObjectId }, gmail: GmailProvenance) {
  const scope = scopeFor(owner, connection);
  return !!scope && scope['gmail.connectionId'].equals(gmail.connectionId) &&
    scope['gmail.mailboxKey'] === gmail.mailboxKey && scope['gmail.approvalRevision'] === gmail.approvalRevision &&
    scope['gmail.monitoringRevision'] === gmail.monitoringRevision &&
    gmail.receivedAt >= scope['gmail.receivedAt'].$gte;
}

export function connectionGuard(owner: SourceOwner, gmail: GmailProvenance) {
  return {
    _id: gmail.connectionId, user: owner.userId, status: 'connected' as const, monitoringRevision: gmail.monitoringRevision,
    'monitoringApproval.approvedRevision': gmail.approvalRevision,
    'monitoringApproval.householdId': owner.householdId, 'monitoringApproval.approvedBy': owner.userId
  };
}
