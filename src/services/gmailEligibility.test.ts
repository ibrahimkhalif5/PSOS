import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { isGmailMessageEligible, monitoringPolicyVersion } from './gmailEligibility.js';

const user = new Types.ObjectId();
const householdId = new Types.ObjectId();
const _id = new Types.ObjectId();
const scope = {
  senderEmails: ['school@example.test'], labelIds: ['Label_1'],
  blockedSenderEmails: ['blocked@example.test'], blockedLabelIds: ['Label_2']
};
const connection = {
  _id, user, ...scope, status: 'connected' as const, email: 'owner@example.test',
  encryptedAccessToken: 'unused', accessTokenExpiresAt: null,
  createdAt: new Date(), updatedAt: new Date(), monitoringRevision: 5,
  monitoringApproval: {
    ...scope, approvedBy: user, approvedAt: new Date(1000), householdId,
    policyVersion: monitoringPolicyVersion, approvedRevision: 4
  }
};
const context = {
  ownerUserId: String(user), householdId: String(householdId), connectionId: String(_id), revision: 5
};
const message = { senderEmail: ' School@Example.test ', labelIds: [] as string[], receivedAt: new Date(1100) };

describe('Gmail intake eligibility', () => {
  it('allows an exact normalized sender OR label after approval, with blocks taking precedence', () => {
    expect(isGmailMessageEligible(connection, context, message)).toBe(true);
    const byLabel = { ...message, senderEmail: 'other@example.test', labelIds: ['Label_1'] };
    expect(isGmailMessageEligible(connection, context, byLabel)).toBe(true);
    expect(isGmailMessageEligible(connection, context, { ...byLabel, senderEmail: 'BLOCKED@example.test' })).toBe(false);
    expect(isGmailMessageEligible(connection, context, { ...message, labelIds: ['Label_1', 'Label_2'] })).toBe(false);
    expect(isGmailMessageEligible(connection, context, { ...message, senderEmail: 'preschool@example.test' })).toBe(false);
  });

  it.each(['', 'School', 'x@y.test,school@example.test', 'a@b.test\r\nFrom: school@example.test',
    'School <school@example.test>', 'x..y@z.test', 'a@bad-.test', 'a@b@c.test'])(
    'rejects ambiguous or invalid bare mailboxes even with approved labels (%s)', senderEmail => {
      expect(isGmailMessageEligible(connection, context, { ...message, senderEmail, labelIds: ['Label_1'] })).toBe(false);
    });

  it('fails closed for missing, disabled, revoked, empty, stale, expanded or misbound grants', () => {
    for (const state of [
      null, { ...connection, monitoringApproval: undefined }, { ...connection, status: 'reconnect_required' as const },
      { ...connection, senderEmails: [], labelIds: [] }, { ...connection, blockedLabelIds: [] },
      { ...connection, senderEmails: [...scope.senderEmails, 'new@example.test'] },
      { ...connection, monitoringApproval: { ...connection.monitoringApproval, policyVersion: 'obsolete' } },
      { ...connection, monitoringApproval: { ...connection.monitoringApproval, approvedBy: new Types.ObjectId() } }
    ]) expect(isGmailMessageEligible(state, context, message)).toBe(false);
    for (const change of [{ revision: 4 }, { householdId: 'other' }, { ownerUserId: 'other' },
      { connectionId: String(new Types.ObjectId()) }]) {
      expect(isGmailMessageEligible(connection, { ...context, ...change }, message)).toBe(false);
    }
    expect(isGmailMessageEligible(connection, context, { ...message, receivedAt: new Date(999) })).toBe(false);
  });
});
