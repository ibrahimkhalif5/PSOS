import type { Types } from 'mongoose';
import type { GmailConnection, GmailScope } from '../models/GmailConnection.js';
import {
  isGmailLabelId, normalizeGmailMailbox, type GmailPreferencesInput
} from '../validation/gmailPreferences.js';

export const monitoringPolicyVersion = 'gmail-monitoring-v1';

export function gmailScope(connection: Partial<GmailScope>): GmailScope {
  return {
    senderEmails: connection.senderEmails ?? [],
    labelIds: connection.labelIds ?? [],
    blockedSenderEmails: connection.blockedSenderEmails ?? [],
    blockedLabelIds: connection.blockedLabelIds ?? []
  };
}

export function hasSelections(scope: GmailScope) {
  return scope.senderEmails.length > 0 || scope.labelIds.length > 0;
}

export function expandsAccess(previous: GmailScope, next: GmailScope) {
  return next.senderEmails.some(email => !previous.senderEmails.includes(email)) ||
    next.labelIds.some(id => !previous.labelIds.includes(id)) ||
    previous.blockedSenderEmails.some(email => !next.blockedSenderEmails.includes(email)) ||
    previous.blockedLabelIds.some(id => !next.blockedLabelIds.includes(id));
}

type Match = 'sender' | 'label' | 'both';

function matchSources(
  preferences: GmailPreferencesInput, senderEmail: string, messageLabelIds: readonly string[]
): Match | null {
  const sender = normalizeGmailMailbox(senderEmail);
  if (!sender || !Array.isArray(messageLabelIds) || !messageLabelIds.every(isGmailLabelId)) return null;
  const scope = gmailScope(preferences);
  if (scope.blockedSenderEmails.includes(sender) ||
      messageLabelIds.some(id => scope.blockedLabelIds.includes(id))) return null;
  const bySender = scope.senderEmails.includes(sender);
  const byLabel = messageLabelIds.some(id => scope.labelIds.includes(id));
  if (bySender) return byLabel ? 'both' : 'sender';
  return byLabel ? 'label' : null;
}

// Preference matching alone never authorizes intake.
export function matchesGmailMonitoringPreferences(
  preferences: GmailPreferencesInput, senderEmail: string, messageLabelIds: readonly string[]
): boolean {
  return matchSources(preferences, senderEmail, messageLabelIds) !== null;
}

export function activeApproval(connection: GmailConnection) {
  const approval = connection.monitoringApproval;
  const scope = gmailScope(connection);
  if (connection.status !== 'connected' || !approval ||
      approval.policyVersion !== monitoringPolicyVersion ||
      !approval.approvedBy.equals(connection.user) ||
      !(approval.approvedRevision <= (connection.monitoringRevision ?? 0)) ||
      !hasSelections(scope) || expandsAccess(approval, scope)) return undefined;
  return approval;
}

export interface GmailSourceContext {
  connectionId: string;
  ownerUserId: string;
  householdId: string;
  revision: number;
  leaseId?: string;
  approvalRevision?: number;
}

type Connection = (GmailConnection & { _id: Types.ObjectId }) | null;
type Message = { senderEmail: string; labelIds: readonly string[]; receivedAt: Date };

// Supply the current owner and revision from trusted server state, never the request body.
export function gmailEligibilityMatch(
  connection: Connection, context: GmailSourceContext, message: Message
): Match | null {
  if (!connection || !connection._id.equals(context.connectionId) || !connection.user.equals(context.ownerUserId) ||
      connection.monitoringRevision !== context.revision) return null;
  const approval = activeApproval(connection);
  if (!approval || !approval.householdId.equals(context.householdId) ||
      !(message.receivedAt >= approval.approvedAt)) return null;
  return matchSources(gmailScope(connection), message.senderEmail, message.labelIds);
}

export function isGmailMessageEligible(connection: Connection, context: GmailSourceContext, message: Message) {
  return gmailEligibilityMatch(connection, context, message) !== null;
}
