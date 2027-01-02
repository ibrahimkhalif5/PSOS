import { join } from 'node:path';
import mongoose, { Types } from 'mongoose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel } from '../models/Source.js';
import { UserModel } from '../models/User.js';
import { LocalStorage } from '../storage/localStorage.js';
import { SourceFiles } from './sourceFiles.js';
import { useIsolatedReplicaSet } from '../test/isolatedReplicaSet.js';
import { createMongoOperations } from './accountDeletion.js';
import { disconnectGmailConnection, updateGmailPreferences } from './gmailConnections.js';
import { monitoringPolicyVersion } from './gmailEligibility.js';
import { updateGmailMonitoring } from './gmailMonitoring.js';
import { persistGmailSource } from './gmailSources.js';
import { createManualSource, getSource, listSources } from './sources.js';

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class { setCredentials() {} async revokeToken() {} } },
    gmail: () => ({ users: { labels: { list: async () => ({
      data: { labels: [{ id: 'Label_1', name: 'Test' }] }
    }) } } })
  }
}));
vi.mock('./gmailTokenEncryption.js', () => ({ decryptGmailToken: () => 'synthetic' }));
vi.mock('../config/env.js', () => ({
  getGmailOAuthConfiguration: () => ({}),
  GmailOAuthConfigurationError: class extends Error {}
}));

const scope = {
  senderEmails: ['office@school.example'], labelIds: ['Label_1'],
  blockedSenderEmails: ['blocked@school.example'], blockedLabelIds: []
};
const candidate = {
  senderEmail: scope.senderEmails[0], labelIds: ['Label_1'], messageId: 'message_1',
  receivedAt: new Date(2000), parts: [{ partId: '1' }, { partId: '2', attachmentId: 'external_1' }]
};

describe.skipIf(!process.env.PARENTSOS_TEST_MONGOD)('Gmail persistence on an isolated replica set', () => {
  const root = useIsolatedReplicaSet();
  beforeAll(async () => {
    await Promise.all([HouseholdModel.init(), SourceModel.init(), GmailConnectionModel.init(), UserModel.init()]);
  });

  async function owner() {
    const user = new Types.ObjectId();
    const household = await HouseholdModel.create({ ownerUserId: user });
    return { ownerUserId: user.toString(), householdId: household._id.toString() };
  }

  async function connect(adult: Awaited<ReturnType<typeof owner>>, alias = 'school') {
    const connection = await GmailConnectionModel.create({
      user: adult.ownerUserId, email: alias + adult.ownerUserId + '@example.test', encryptedAccessToken: 'unused',
      ...scope, monitoringRevision: 3, monitoringApproval: {
        ...scope, householdId: adult.householdId, approvedBy: adult.ownerUserId,
        approvedAt: new Date(1000), approvedRevision: 2, policyVersion: monitoringPolicyVersion
      },
      syncState: { historyId: '18446744073709551615', checkpointAt: new Date(1500) }
    });
    return { ...adult, connectionId: connection._id.toString(), revision: 3 };
  }

  it('serializes concurrent insertions and overlapping matches without returning existing records', async () => {
    const context = await connect(await owner());
    const results = await Promise.all([
      persistGmailSource(context, candidate),
      persistGmailSource(context, { ...candidate, labelIds: [] }),
      persistGmailSource(context, { ...candidate, senderEmail: 'other@example.test' })
    ]);
    expect(results.map(result => result.status).sort()).toEqual(['created', 'duplicate', 'duplicate']);
    expect(await persistGmailSource(context, candidate)).toEqual({ status: 'duplicate' });
    const records = await SourceModel.find({ householdId: context.householdId }).select('+gmail +dedupeKey').lean();
    expect(records).toHaveLength(1);
    expect(records[0].dedupeKey).toMatch(/^gmail:v1:[a-f0-9]{64}$/);
    expect(records[0].gmail).toMatchObject({
      messageId: candidate.messageId, parts: candidate.parts, monitoringRevision: 3, approvalRevision: 2,
      availability: 'referenced'
    });
    expect(JSON.stringify(records)).not.toContain('@');
    expect(records[0].attachments).toBeUndefined();
    const projected = await SourceModel.findById(records[0]._id).lean();
    expect(projected).not.toHaveProperty('gmail');
    expect(projected).not.toHaveProperty('dedupeKey');
  });

  it('isolates mailboxes and never rebinds a duplicate to a replacement connection', async () => {
    const adult = await owner();
    const first = await connect(adult);
    const second = await connect(adult, 'second');
    for (const context of [first, second]) {
      expect(await persistGmailSource(context, candidate)).toEqual({ status: 'created' });
    }
    expect(await disconnectGmailConnection(adult.ownerUserId, first.connectionId)).toBe(true);
    expect(await GmailConnectionModel.exists({ _id: first.connectionId })).toBeNull();
    expect(await persistGmailSource(first, candidate)).toEqual({ status: 'ineligible' });
    const replacement = await connect(adult);
    expect(await persistGmailSource(replacement, candidate)).toEqual({ status: 'duplicate' });
    const records = await SourceModel.find({ householdId: adult.householdId }).select('+gmail').lean();
    expect(records.map(row => String(row.gmail?.connectionId)).sort()).toEqual([first.connectionId, second.connectionId].sort());
    expect(new Set(records.map(row => row.gmail?.mailboxKey)).size).toBe(2);
  });

  it('denies stale, blocked, historical, disabled, revoked, foreign and non-owner contexts', async () => {
    const adult = await owner();
    const other = await owner();
    const context = await connect(adult);
    for (const change of [{ revision: 2 }, { ownerUserId: other.ownerUserId }, { householdId: other.householdId }]) {
      expect(await persistGmailSource({ ...context, ...change }, candidate)).toEqual({ status: 'ineligible' });
    }
    const wrongOwner = await connect({ ...other, householdId: adult.householdId });
    expect(await persistGmailSource(wrongOwner, candidate)).toEqual({ status: 'ineligible' });
    for (const change of [{ receivedAt: new Date(999) }, { senderEmail: scope.blockedSenderEmails[0] }]) {
      expect(await persistGmailSource(context, { ...candidate, ...change })).toEqual({ status: 'ineligible' });
    }
    await GmailConnectionModel.updateOne({ _id: context.connectionId }, { status: 'reconnect_required' });
    expect(await persistGmailSource(context, candidate)).toEqual({ status: 'ineligible' });
    await updateGmailMonitoring(context.ownerUserId, context.connectionId, { enabled: false });
    expect(await GmailConnectionModel.exists({ _id: context.connectionId, syncState: { $exists: true } })).toBeNull();
    expect(await SourceModel.exists({ householdId: adult.householdId })).toBeNull();
  });

  it('keeps one private checkpoint, invalidates stale work and resets progress at fresh approval', async () => {
    const context = await connect(await owner());
    const { ownerUserId, connectionId } = context;
    const read = () => GmailConnectionModel.findById(connectionId).select('+syncState').lean().orFail();
    expect((await read()).syncState?.historyId).toBe('18446744073709551615');
    expect(await GmailConnectionModel.findById(connectionId).lean()).not.toHaveProperty('syncState');
    await updateGmailPreferences(ownerUserId, connectionId, { ...scope, labelIds: [] });
    expect(await persistGmailSource(context, candidate)).toEqual({ status: 'ineligible' });
    expect((await read()).syncState?.historyId).toBe('18446744073709551615');
    await updateGmailPreferences(ownerUserId, connectionId, { ...scope, labelIds: [], blockedSenderEmails: [] });
    expect((await read()).syncState).toBeUndefined();
    const enabled = await updateGmailMonitoring(ownerUserId, connectionId, {
      enabled: true, revision: 5, monitoringApproved: true, policyVersion: monitoringPolicyVersion
    });
    expect(enabled).toMatchObject({ status: 'ok', monitoring: { enabled: true, revision: 6 } });
    expect((await read()).syncState).toEqual({ failureCount: 0 });
    expect(await persistGmailSource({ ...context, revision: 6 }, candidate)).toEqual({ status: 'ineligible' });
    await updateGmailMonitoring(ownerUserId, connectionId, { enabled: false });
    expect(await persistGmailSource({ ...context, revision: 7 }, { ...candidate, receivedAt: new Date() }))
      .toEqual({ status: 'ineligible' });
    expect((await read()).syncState).toBeUndefined();
  });

  it('excludes Gmail before pagination and preserves manual duplicate behavior', async () => {
    const context = await connect(await owner());
    const { householdId, ownerUserId } = context;
    const note = { kind: 'note', text: 'sample', submissionApproved: true } as const;
    await createManualSource(householdId, ownerUserId, note);
    expect(await createManualSource(householdId, ownerUserId, note)).toEqual({ status: 'duplicate' });
    await persistGmailSource(context, candidate);
    const record = await SourceModel.findOne({ householdId, kind: 'gmail_email' }).orFail();
    expect(await getSource(householdId, record.id)).toBeNull();
    const other = await owner();
    expect(await getSource(other.householdId, record.id)).toBeNull();
    const storage = await LocalStorage.create(join(root(), 'download-check'));
    const read = vi.spyOn(storage, 'read');
    const files = new SourceFiles(storage, { scan: async () => 'error' });
    expect(await files.download({ householdId, userId: ownerUserId }, record.id,
      new Types.ObjectId().toString(), new AbortController().signal)).toBeNull();
    expect(read).not.toHaveBeenCalled();
    const page = await listSources(householdId, { limit: 1 });
    expect(page).toMatchObject({ sources: [{ kind: 'note' }], nextCursor: null });
    expect(JSON.stringify(page)).not.toContain('gmail');
  });

  it('rolls back authorization locks on validation errors and rejects work after a racing disable', async () => {
    const context = await connect(await owner());
    const { ownerUserId, connectionId, householdId } = context;
    const version = async () => (await GmailConnectionModel.findById(connectionId).orFail()).__v;
    const before = await version();
    await expect(persistGmailSource(context, { ...candidate, parts: [{ partId: '' }] })).rejects.toThrow();
    expect(await version()).toBe(before);
    const [write, disabled] = await Promise.all([
      persistGmailSource(context, candidate), updateGmailMonitoring(ownerUserId, connectionId, { enabled: false })
    ]);
    expect(disabled.status).toBe('ok');
    expect(['created', 'ineligible']).toContain(write.status);
    expect(await persistGmailSource(context, { ...candidate, messageId: 'after-disable' })).toEqual({ status: 'ineligible' });
    expect(await SourceModel.countDocuments({ householdId })).toBe(write.status === 'created' ? 1 : 0);
    expect(await GmailConnectionModel.exists({ _id: connectionId, syncState: { $exists: true } })).toBeNull();
  });

  it('rolls back account cleanup together, then serializes deletion against in-flight persistence', async () => {
    const context = await connect(await owner());
    const user = new Types.ObjectId(context.ownerUserId);
    const household = new Types.ObjectId(context.householdId);
    await mongoose.connection.collection(UserModel.collection.name).insertOne({ _id: user });
    await persistGmailSource(context, candidate);
    const remove = (rollback: boolean) => mongoose.connection.transaction(async session => {
      const operations = createMongoOperations(session);
      expect(await operations.deleteAccountData(user)).toBe(true);
      await operations.deleteOwnedHousehold(household, user);
      if (rollback) throw new Error('rollback');
    });
    await expect(remove(true)).rejects.toThrow('rollback');
    expect(await GmailConnectionModel.exists({ user, 'syncState.historyId': '18446744073709551615' })).toBeTruthy();
    expect(await SourceModel.exists({ householdId: household })).toBeTruthy();
    await Promise.all([remove(false), persistGmailSource(context, { ...candidate, messageId: 'late' })]);
    expect(await GmailConnectionModel.exists({ user })).toBeNull();
    expect(await SourceModel.exists({ householdId: household })).toBeNull();
    expect(await persistGmailSource(context, candidate)).toEqual({ status: 'ineligible' });
  });
});
