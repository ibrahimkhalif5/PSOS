import { gmailMailboxKey, gmailDedupeKey } from '../lib/gmailIdentity.js';
import mongoose from 'mongoose';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import type { GmailPartReference } from '../models/GmailSource.js';
import { SourceModel } from '../models/Source.js';
import { gmailEligibilityMatch, type GmailSourceContext } from './gmailEligibility.js';
import { isSourceDuplicate, lockOwnedHousehold } from './sources.js';

class IneligibleSource extends Error {}

interface GmailCandidate {
  messageId: string;
  threadId?: string;
  receivedAt: Date;
  senderEmail: string;
  labelIds: readonly string[];
  parts?: readonly GmailPartReference[];
}

// Internal only. The caller supplies trusted provider metadata and the original job context.
// Never return or rebind an existing record on duplicate, including after reconnect.
export async function persistGmailSource(context: GmailSourceContext, message: GmailCandidate) {
  const { householdId, ownerUserId, connectionId, revision } = context;
  if (![householdId, ownerUserId, connectionId].every(id => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)) ||
      !Number.isSafeInteger(revision) || revision < 1 || !(message.receivedAt instanceof Date) ||
      typeof message.messageId !== 'string') return { status: 'ineligible' } as const;

  await SourceModel.init();
  try {
    return await mongoose.connection.transaction(async session => {
      // Write both authorization roots so concurrent deletes or grant changes conflict
      // and the transaction retries against fresh state. A snapshot read is insufficient.
      const connection = await GmailConnectionModel.findOneAndUpdate(
        { _id: connectionId, user: ownerUserId, status: 'connected', monitoringRevision: revision,
          ...(context.leaseId && {
            'syncState.lease.id': context.leaseId, 'syncState.lease.expiresAt': { $gt: new Date() },
            'monitoringApproval.approvedRevision': context.approvalRevision
          }),
          'monitoringApproval.householdId': householdId, 'monitoringApproval.approvedBy': ownerUserId },
        { $inc: { __v: 1 } },
        { session, returnDocument: 'after', timestamps: false }
      ).select('user email status senderEmails labelIds blockedSenderEmails blockedLabelIds monitoringRevision monitoringApproval syncState.lease');
      const matchedBy = gmailEligibilityMatch(connection, context, message);
      if (!connection?.monitoringApproval || !matchedBy ||
          !await lockOwnedHousehold(householdId, ownerUserId, session)) throw new IneligibleSource();

      const owner = connection.user.toHexString();
      const mailboxKey = gmailMailboxKey(owner, connection.email);
      const dedupeKey = gmailDedupeKey(owner, mailboxKey, message.messageId);
      const source = new SourceModel({
        householdId, createdByUserId: connection.user, kind: 'gmail_email', dedupeKey,
        gmail: {
          connectionId: connection._id, mailboxKey, messageId: message.messageId,
          threadId: message.threadId, receivedAt: message.receivedAt, parts: message.parts,
          matchedBy,
          monitoringRevision: revision, approvalRevision: connection.monitoringApproval.approvedRevision,
          availability: 'referenced'
        }
      });
      if (context.leaseId && (!connection.syncState?.lease ||
          connection.syncState.lease.expiresAt.getTime() <= Date.now())) throw new IneligibleSource();
      await source.save({ session });
      return { status: 'created' } as const;
    });
  } catch (error) {
    if (error instanceof IneligibleSource) return { status: 'ineligible' } as const;
    if (isSourceDuplicate(error)) return { status: 'duplicate' } as const;
    throw error;
  }
}
