import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { SourceModel } from './Source.js';
import { GmailConnectionModel } from './GmailConnection.js';
import { uploadContext } from '../validation/upload.js';

const gmail = {
  connectionId: new Types.ObjectId(), mailboxKey: 'b'.repeat(64), messageId: 'm1', threadId: 't1',
  receivedAt: new Date(), approvalRevision: 2, monitoringRevision: 3, matchedBy: 'label',
  availability: 'referenced', parts: [{ partId: '0.1' }, { partId: '2', attachmentId: 'att_1' }]
};
const source = {
  householdId: new Types.ObjectId(), createdByUserId: new Types.ObjectId(), kind: 'gmail_email',
  gmail, dedupeKey: 'gmail:v1:' + 'c'.repeat(64)
};

describe('Gmail reference schema', () => {
  it('stores only provenance and unverified part references', async () => {
    const row = new SourceModel(source);
    await row.validate();
    expect(row.gmail?.parts?.map(part => ({ partId: part.partId, attachmentId: part.attachmentId }))).toEqual(gmail.parts);
    expect(row.processingStatus).toBe('not_started');
    expect(row.submissionApprovedAt).toBeUndefined();
    expect(row.attachments).toBeUndefined();
    expect(row.text).toBeUndefined();
    expect(SourceModel.schema.path('gmail').options.select).toBe(false);
    await new SourceModel({ ...source, gmail: { ...gmail, parts: undefined, threadId: undefined } }).validate();
  });

  it('rejects cross-kind fields and prevents manual multipart creation', async () => {
    for (const change of [
      { gmail: undefined }, { dedupeKey: 'manual-key' }, { submissionApprovedAt: new Date() }, { text: 'raw' }, { title: 'subject' },
      { attachments: [] }, { kind: 'note', text: 'note', submissionApprovedAt: new Date() },
      { kind: 'typed_document', text: 'doc', submissionApprovedAt: new Date() }
    ]) await expect(new SourceModel({ ...source, ...change }).validate()).rejects.toThrow();
    expect(() => uploadContext({ kind: 'gmail_email', submissionApproved: 'true' })).toThrow();
  });

  it('rejects malformed provenance, duplicate parts, raw data and invented scan results', async () => {
    for (const change of [
      { connectionId: undefined }, { messageId: '' }, { mailboxKey: 'address@example.test' },
      { messageId: 42 }, { threadId: 'bad/id' }, { receivedAt: 'invalid' }, { approvalRevision: 4 }, { monitoringRevision: 2.5 },
      { availability: 'clean' }, { parts: [{ attachmentId: 'only' }] }, { parts: [{ partId: '1', attachmentId: '' }] },
      { parts: [{ partId: 'a' }, { partId: 'a' }] },
      { parts: [{ partId: '1', attachmentId: 'a' }, { partId: '2', attachmentId: 'a' }] },
      { parts: [{ partId: '1', scanStatus: 'clean' }] }, { parts: [{ partId: '1', data: 'bytes' }] },
      { body: 'forbidden' }, { parts: [null] }
    ]) {
      await expect(new SourceModel({ ...source, gmail: { ...gmail, ...change } }).validate(),
        JSON.stringify(change)).rejects.toThrow();
    }
  });

  it('keeps a single private checkpoint and never coerces numeric history IDs or stores error text', async () => {
    const base = { user: new Types.ObjectId(), email: 'owner@example.test', encryptedAccessToken: 'unused' };
    const row = new GmailConnectionModel({ ...base, syncState: { historyId: '18446744073709551615' } });
    await row.validate();
    expect(row.syncState?.historyId).toBe('18446744073709551615');
    expect(row.toJSON()).not.toHaveProperty('syncState');
    for (const syncState of [[{}, {}], { historyId: 123 }, { historyId: 'text' },
      { failureCount: -1 }, { lastFailure: 'unfiltered error' }, { checkpointAt: 'invalid' }]) {
      await expect(new GmailConnectionModel({ ...base, syncState }).validate()).rejects.toThrow();
    }
  });
});
