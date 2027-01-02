import { Readable } from 'node:stream';
import { approveContent, readGmailContent } from './gmailContent.js';
import mongoose, { Types } from 'mongoose';
import { gmailWorkerConfig } from '../config/gmailWorker.js';
import { UserModel } from '../models/User.js';
import { createMongoOperations } from './accountDeletion.js';
import { runGmailWorkerBatch } from './gmailWorker.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel } from '../models/Source.js';
import { useIsolatedReplicaSet } from '../test/isolatedReplicaSet.js';
import { disconnectGmailConnection, updateGmailPreferences } from './gmailConnections.js';
import { monitoringPolicyVersion } from './gmailEligibility.js';
import { updateGmailMonitoring } from './gmailMonitoring.js';
import { gmailSynchronization } from './gmailSync.js';
import { decryptGmailToken, encryptGmailToken } from './gmailTokenEncryption.js';

const { list, get, refresh } = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), refresh: vi.fn() }));
vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class {
      transporter = { interceptors: { request: { add: vi.fn() } } };
      tokens?: (value: unknown) => void;
      setCredentials() {}
      async revokeToken() {}
      on(_event: string, callback: (value: unknown) => void) { this.tokens = callback; }
      async getAccessToken() { this.tokens?.(await refresh()); }
    } },
    gmail: () => ({ users: { messages: { list, get }, labels: {
      list: async () => ({ data: { labels: [{ id: 'Label_1', name: 'Test' }] } })
    } } })
  }
}));
vi.mock('../config/env.js', () => ({
  getGmailOAuthConfiguration: () => ({}),
  getGoogleOAuthTokenEncryptionKey: () => Buffer.alloc(32, 5),
  GmailOAuthConfigurationError: class extends Error {}
}));

const sender = 'office@school.example';
const base = { senderEmails: [sender], labelIds: [], blockedSenderEmails: [], blockedLabelIds: [] };
const failure = (status: number) => ({ response: { status } });
const page = (ids: string[], nextPageToken?: string) => ({ data: { messages: ids.map(id => ({ id })), nextPageToken } });
let boundary: number;
function message(id: string, from = sender, labels: string[] = [], date = boundary) {
  return { data: {
    id, internalDate: String(date), labelIds: labels, payload: { headers: [{ name: 'From', value: from }] }
  } };
}
const fixtures: string[] = [];
async function setup(preferences = {}, changes = {}, user = new Types.ObjectId()) {
  const household = await HouseholdModel.findOne({ ownerUserId: user }) ?? await HouseholdModel.create({ ownerUserId: user });
  const scope = { ...base, ...preferences };
  const row = await GmailConnectionModel.create({
    user, email: new Types.ObjectId() + '@example.test',
    encryptedAccessToken: encryptGmailToken('original'), encryptedRefreshToken: encryptGmailToken('refresh'),
    accessTokenExpiresAt: new Date(Date.now() + 3600000),
    ...scope, monitoringRevision: 2, monitoringApproval: {
      ...scope, approvedBy: user, householdId: household.id, approvedAt: new Date(boundary),
      approvedRevision: 2, policyVersion: monitoringPolicyVersion
    },
    syncState: { failureCount: 0 }, ...changes
  });
  const owner = String(user);
  const id = row._id.toString();
  fixtures.push(id);
  return {
    id, owner, household,
    run: () => gmailSynchronization(owner, id, 'run'), status: () => gmailSynchronization(owner, id, 'status'),
    state: async () => (await GmailConnectionModel.findById(id).select('+syncState').lean().orFail()).syncState,
    records: () => SourceModel.find({ 'gmail.connectionId': id }).select('+gmail').lean()
  };
}

describe.skipIf(!process.env.PARENTSOS_TEST_MONGOD)('bounded Gmail sync with mocked Gmail and isolated MongoDB', () => {
  useIsolatedReplicaSet();
  beforeAll(async () => {
    await Promise.all([HouseholdModel.init(), GmailConnectionModel.init(), SourceModel.init()]);
  });
  beforeEach(() => {
    boundary = Date.now() - 30000;
    list.mockReset().mockResolvedValue(page(['m1']));
    get.mockReset().mockImplementation(async ({ id }) => message(id));
    refresh.mockReset().mockResolvedValue({ access_token: 'renewed', expiry_date: Date.now() + 3600000 });
  });
  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    // Only this test's synthetic rows in the verified disposable replica set.
    if (fixtures.length) await GmailConnectionModel.deleteMany({ _id: { $in: fixtures.splice(0) } });
  });

  it('makes zero message requests for invalid ownership, empty, revoked, disabled or unsafe selections', async () => {
    const account = await setup();
    const other = String(new Types.ObjectId());
    expect(await gmailSynchronization(other, account.id, 'run')).toEqual({ status: 'not_found' });
    expect(await gmailSynchronization(other, account.id, 'status')).toEqual({ status: 'not_found' });
    for (const test of [
      await setup({ senderEmails: [] }), await setup({}, { monitoringApproval: undefined }),
      await setup({}, { status: 'reconnect_required' }), await setup({ senderEmails: ['a@example.test OR in:anywhere'] }),
      await setup({ senderEmails: [], labelIds: ['SPAM', 'TRASH'] })
    ]) expect((await test.run()).status).not.toBe('ok');
    const parent = await setup();
    await HouseholdModel.deleteOne({ _id: account.household.id });
    await HouseholdMembershipModel.create({
      householdId: parent.household.id, invitedBy: parent.owner, invitationId: new Types.ObjectId(),
      userId: account.owner, invitedAt: new Date(), acceptedAt: new Date(), status: 'accepted'
    });
    expect(await account.status()).toEqual({ status: 'owner_required' });
    expect(await gmailSynchronization(account.owner, parent.id, 'run')).toEqual({ status: 'not_found' });
    expect(await account.run()).toEqual({ status: 'owner_required' });
    expect(list).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('unions independent searches, deduplicates before metadata and enforces exact time, blocks and minimal fields', async () => {
    const account = await setup({
      labelIds: ['Label_1', 'Label_2'], blockedSenderEmails: ['blocked@school.example'], blockedLabelIds: ['Blocked']
    });
    list.mockResolvedValueOnce(page(['m1', 'old', 'future', 'denied', 'spam', 'trash', 'ambiguous']))
      .mockResolvedValueOnce(page(['m1', 'm2', 'blocked', 'gone'])).mockResolvedValueOnce(page(['m2']));
    const data: Record<string, ReturnType<typeof message>> = {
      m1: message('m1', 'Office <OFFICE@school.example>', ['Label_1']),
      m2: message('m2', 'teacher@school.example', ['Label_2']),
      old: message('old', sender, [], boundary - 1), future: message('future', sender, [], Date.now() + 60000),
      denied: message('denied', sender, ['Blocked']), blocked: message('blocked', 'blocked@school.example', ['Label_1']),
      spam: message('spam', sender, ['SPAM']), trash: message('trash', sender, ['TRASH']),
      ambiguous: message('ambiguous', 'one@a.example, two@b.example', ['Label_1'])
    };
    get.mockImplementation(async ({ id }) => {
      if (id === 'gone') throw failure(404);
      return data[id];
    });
    const result = await account.run();
    expect(result).toMatchObject({ status: 'ok', sync: {
      status: 'complete', eligible: 2, registered: 2, duplicates: 0, hasMore: false, failure: null
    } });
    expect(await account.status()).toEqual(result);
    expect(JSON.stringify(result)).not.toMatch(/m1|school|connection|cursor|lease|policy|token|__|\$/i);
    const calls = list.mock.calls.map(([params]) => params);
    const checkpoint = (await account.state())!.checkpointAt!;
    const time = 'after:' + Math.ceil(boundary / 1000) + ' before:' + Math.ceil(checkpoint.getTime() / 1000);
    expect(calls.map(call => call.q)).toEqual(['from:"' + sender + '" ' + time, time, time]);
    expect(calls.map(call => call.labelIds)).toEqual([undefined, ['Label_1'], ['Label_2']]);
    expect(calls.every(call => call.includeSpamTrash === false && call.fields === 'messages(id),nextPageToken')).toBe(true);
    expect(get).toHaveBeenCalledTimes(10);
    for (const [params] of get.mock.calls) expect(params).toEqual({
      userId: 'me', id: expect.any(String), metadataHeaders: ['From'], format: 'metadata',
      fields: 'id,internalDate,labelIds,payload(headers(name,value))'
    });
    const stored = await account.records();
    expect(stored.map(row => row.gmail?.matchedBy).sort()).toEqual(['both', 'label']);
    expect(stored.every(row => row.gmail?.parts === undefined)).toBe(true);
  });

  it('continues a fixed window across capped pages, exact timestamp ties and overlap on a later run', async () => {
    vi.stubEnv('GMAIL_SYNC_MAX_CANDIDATES', '2');
    const account = await setup();
    list.mockResolvedValueOnce(page(['one', 'two'], 'page-2')).mockResolvedValueOnce(page(['three']));
    expect(await account.run()).toMatchObject({ sync: { hasMore: true, registered: 2 } });
    const unfinished = await account.state();
    expect(unfinished?.checkpointAt).toBeUndefined();
    expect(unfinished?.cursor?.pageToken).toBe('page-2');
    expect(await account.run()).toMatchObject({ sync: { hasMore: false, registered: 1 } });
    expect(list.mock.calls[1][0]).toMatchObject({ pageToken: 'page-2', q: list.mock.calls[0][0].q });
    expect((await account.state())?.checkpointAt).toEqual(unfinished?.cursor?.until);
    const newTime = unfinished!.cursor!.until.getTime();
    list.mockResolvedValueOnce(page(['two', 'new']));
    get.mockImplementation(async ({ id }) => message(id, sender, [], id === 'new' ? newTime : boundary));
    expect(await account.run()).toMatchObject({ sync: { duplicates: 1, registered: 1 } });
    expect(await account.records()).toHaveLength(4);
  });

  it('bounds page count, concurrency and oldest-first windows for a backlog', async () => {
    vi.stubEnv('GMAIL_SYNC_MAX_PAGES', '1');
    vi.stubEnv('GMAIL_SYNC_WINDOW_MINUTES', '1');
    vi.stubEnv('GMAIL_SYNC_CONCURRENCY', '2');
    boundary -= 90000;
    const account = await setup({ labelIds: ['Label_1'] });
    let active = 0;
    let peak = 0;
    list.mockResolvedValueOnce(page(['m1', 'm2', 'm3'])).mockResolvedValueOnce(page([]));
    get.mockImplementation(async ({ id }) => {
      active++;
      peak = Math.max(active, peak);
      await new Promise(resolve => setTimeout(resolve, 25));
      active--;
      return message(id);
    });
    expect(await account.run()).toMatchObject({ sync: { hasMore: true, registered: 3 } });
    expect(peak).toBe(2);
    expect(list).toHaveBeenCalledTimes(1);
    expect((await account.state())?.cursor?.queryIndex).toBe(1);
    expect(await account.run()).toMatchObject({ sync: { hasMore: true } });
    expect(list.mock.calls[1][0].labelIds).toEqual(['Label_1']);
    expect((await account.state())?.checkpointAt?.getTime()).toBe(boundary + 60000);
  });

  it('cancels slow provider work at the deadline without advancing or leaving an active claim', async () => {
    vi.stubEnv('GMAIL_SYNC_TIMEOUT_MS', '350');
    const account = await setup();
    list.mockImplementationOnce(() => new Promise(() => {}));
    expect(await account.run()).toEqual({ status: 'timeout' });
    const state = await account.state();
    expect(state?.checkpointAt).toBeUndefined();
    expect(state?.lease).toBeUndefined();
    expect(state?.lastFailure).toBe('timeout');
  });

  it('preserves the failed page and resets expired continuation tokens without committing incomplete windows', async () => {
    const account = await setup();
    list.mockResolvedValueOnce(page(['m1'], 'later')).mockResolvedValueOnce(page(['m2']));
    get.mockResolvedValueOnce(message('m1')).mockRejectedValueOnce(failure(503)).mockRejectedValueOnce(failure(503));
    expect(await account.run()).toEqual({ status: 'provider_unavailable' });
    expect(get).toHaveBeenCalledTimes(3);
    expect(await account.status()).toMatchObject({ sync: { status: 'failed', failure: 'provider_unavailable', registered: 1 } });
    expect((await account.state())?.cursor?.pageToken).toBe('later');
    list.mockRejectedValueOnce(failure(400));
    expect(await account.run()).toEqual({ status: 'pagination_reset' });
    expect(list.mock.calls.at(-1)?.[0].pageToken).toBe('later');
    expect((await account.state())?.checkpointAt).toBeUndefined();
    expect((await account.state())?.cursor?.pageToken).toBeUndefined();
    list.mockResolvedValueOnce(page(['m1', 'm2']));
    expect(await account.run()).toMatchObject({ sync: { registered: 1, duplicates: 1 } });
  });

  it('isolates concurrent claims across accounts and recovers an expired lease', async () => {
    const first = await setup();
    const second = await setup({}, {}, new Types.ObjectId(first.owner));
    list.mockImplementationOnce(async () => {
      expect(await first.status()).toMatchObject({ sync: { status: 'running' } });
      expect(await first.run()).toEqual({ status: 'busy' });
      return page(['m1']);
    });
    expect(await first.run()).toMatchObject({ sync: { registered: 1 } });
    expect(list).toHaveBeenCalledTimes(1);
    await GmailConnectionModel.updateOne({ _id: second.id }, { $set: {
      'syncState.lease': { id: 'abandoned', expiresAt: new Date(0) }
    } });
    expect(await second.status()).toMatchObject({ sync: { failure: 'interrupted' } });
    expect(await second.run()).toMatchObject({ sync: { registered: 1 } });
    expect(await first.records()).toHaveLength(1);
    expect(await second.records()).toHaveLength(1);
  });

  it('fences stale publication and checkpoint writes after a replacement lease takes over', async () => {
    const account = await setup();
    get.mockImplementationOnce(async () => {
      await GmailConnectionModel.updateOne({ _id: account.id }, {
        $set: { 'syncState.lease': { id: 'replacement', expiresAt: new Date(Date.now() + 60000) } }
      });
      return message('m1');
    });
    expect(await account.run()).toEqual({ status: 'changed' });
    expect(await account.records()).toHaveLength(0);
    const state = await account.state();
    expect(state?.lease?.id).toBe('replacement');
    expect(state?.checkpointAt).toBeUndefined();
  });

  it('stops after an ownership change even on an empty result page', async () => {
    const account = await setup();
    list.mockImplementationOnce(async () => {
      await HouseholdModel.deleteOne({ _id: account.household.id });
      return page([]);
    });
    expect(await account.run()).toEqual({ status: 'changed' });
    expect((await account.state())?.checkpointAt).toBeUndefined();
    expect(get).not.toHaveBeenCalled();
  });

  it('invalidates work on expansion, requires renewed approval and rejects earlier mail', async () => {
    const account = await setup();
    get.mockImplementationOnce(async () => {
      await updateGmailPreferences(account.owner, account.id, { ...base, labelIds: ['Label_1'] });
      return message('m1');
    });
    expect(await account.run()).toEqual({ status: 'changed' });
    expect(await account.run()).toEqual({ status: 'disabled' });
    expect(list).toHaveBeenCalledTimes(1);
    await updateGmailMonitoring(account.owner, account.id, {
      enabled: true, monitoringApproved: true, policyVersion: monitoringPolicyVersion, revision: 3
    });
    expect(await account.run()).toMatchObject({ sync: { registered: 0 } });
    expect(await account.records()).toHaveLength(0);
  });

  it.each(['disable', 'disconnect', 'revoked'])('blocks publication after %s during a read', async change => {
    const account = await setup();
    get.mockImplementationOnce(async () => {
      if (change === 'disable') await updateGmailMonitoring(account.owner, account.id, { enabled: false });
      if (change === 'disconnect') await disconnectGmailConnection(account.owner, account.id);
      if (change === 'revoked') throw failure(403);
      return message('m1');
    });
    expect((await account.run()).status).toBe(change === 'revoked' ? 'reconnect_required' : 'changed');
    expect(await account.records()).toHaveLength(0);
    expect((await account.run()).status).not.toBe('ok');
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('keeps refresh credentials when omitted and never upserts after disconnect during refresh', async () => {
    const account = await setup({}, { accessTokenExpiresAt: new Date(0) });
    expect((await account.run()).status).toBe('ok');
    const updated = await GmailConnectionModel.findById(account.id).select('+encryptedAccessToken +encryptedRefreshToken').orFail();
    expect(decryptGmailToken(updated.encryptedAccessToken)).toBe('renewed');
    expect(decryptGmailToken(updated.encryptedRefreshToken!)).toBe('refresh');
    const removed = await setup({}, { accessTokenExpiresAt: new Date(0) });
    refresh.mockImplementationOnce(async () => {
      await disconnectGmailConnection(removed.owner, removed.id);
      return { access_token: 'stale' };
    });
    expect(await removed.run()).toEqual({ status: 'changed' });
    expect(await GmailConnectionModel.exists({ _id: removed.id })).toBeNull();
    expect(list).toHaveBeenCalledTimes(1);
  });

  it('separates quota failures from invalid grants', async () => {
    const account = await setup();
    list.mockRejectedValueOnce({ response: { status: 403, data: { error: { errors: [{ reason: 'userRateLimitExceeded' }] } } } });
    expect(await account.run()).toEqual({ status: 'rate_limited' });
    expect(await account.status()).toMatchObject({ sync: { failure: 'rate_limited' } });
    const expired = await setup({}, { accessTokenExpiresAt: new Date(0) });
    refresh.mockRejectedValueOnce({ response: { status: 400, data: { error: 'invalid_grant' } } });
    expect(await expired.run()).toEqual({ status: 'reconnect_required' });
    expect(await expired.state()).toBeUndefined();
    expect(list).toHaveBeenCalledTimes(1);
  });

  describe('automatic Gmail metadata synchronization', () => {
    const controller = new AbortController();
    const run = (options = {}, signal = controller.signal) =>
      runGmailWorkerBatch({ ...gmailWorkerConfig(), ...options }, signal);
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-28T18:00:00Z'));
      vi.stubEnv('GMAIL_SYNC_WORKER_ENABLED', 'true');
      vi.stubEnv('GMAIL_SYNC_INTERVAL_MS', '60000');
      boundary = Date.now() - 30000;
    });

    it('keeps approval and visible content across a repeated preference save, then fences an expansion', async () => {
      const a = await setup({}, { monitoringApproval: undefined, syncState: undefined });
      const owner = { userId: a.owner, householdId: a.household.id };
      const scope = { ...base, labelIds: ['Label_1'], blockedSenderEmails: ['blocked@example.test'] };
      expect((await updateGmailPreferences(a.owner, a.id, scope)).status).toBe('ok');
      expect((await run()).selected).toBe(0);
      expect(list).not.toHaveBeenCalled();
      const approved = await updateGmailMonitoring(a.owner, a.id, {
        enabled: true, monitoringApproved: true, revision: 3, policyVersion: monitoringPolicyVersion
      });
      expect(approved).toMatchObject({ status: 'ok', monitoring: { enabled: true, revision: 4 } });
      boundary = Date.now() + 2000;
      vi.setSystemTime(boundary + 5000);
      expect((await run()).completed).toBe(1);
      const [source] = await a.records();
      const id = String(source._id);
      const signal = new AbortController().signal;
      await expect(readGmailContent(owner, id, signal)).rejects.toMatchObject({ code: 'CONTENT_APPROVAL_REQUIRED' });
      expect(get).toHaveBeenCalledTimes(1);
      await approveContent(owner, id, true);
      const state = await a.state();
      expect(await updateGmailPreferences(a.owner, a.id, { senderEmails: [sender], labelIds: ['Label_1'] }))
        .toMatchObject({ status: 'ok', preferences: { revision: 4, blockedSenderEmails: scope.blockedSenderEmails } });
      expect(await a.state()).toEqual(state);
      expect(await a.run()).toMatchObject({ sync: { duplicates: 1, registered: 0 } });
      expect(await a.records()).toHaveLength(1);
      get.mockImplementation(async ({ id, format }) => {
        const text = Buffer.from('Synthetic');
        const data = format === 'metadata' ? message(id).data :
          { id, labelIds: [], payload: { mimeType: 'text/plain', body: { size: text.length, data: text.toString('base64url') } } };
        return { status: 200, data: Readable.from([Buffer.from(JSON.stringify(data))]) };
      });
      expect(await readGmailContent(owner, id, signal)).toMatchObject({ content: { text: 'Synthetic' } });
      await updateGmailPreferences(a.owner, a.id, { ...scope, blockedSenderEmails: [] });
      expect((await run()).selected).toBe(0);
      expect(await a.state()).toBeUndefined();
      await expect(readGmailContent(owner, id, signal)).rejects.toMatchObject({ code: 'SOURCE_NOT_FOUND' });
    });

    it('never rounds fractional approval back and reconciles a delayed result exactly once', async () => {
      boundary += 123;
      const a = await setup();
      list.mockResolvedValueOnce(page([])).mockResolvedValue(page(['old', 'delayed']));
      get.mockImplementation(async ({ id }) => message(id, sender, [], id === 'old' ? boundary - 1 : boundary + 2000));
      for (let pass = 0; pass < 3; pass++) {
        await run();
        expect(list.mock.calls[pass][0].q).toContain('after:' + Math.ceil(boundary / 1000));
        vi.setSystemTime((await a.state())!.nextRunAt!);
      }
      expect((await a.records()).map(row => row.gmail?.messageId)).toEqual(['delayed']);
      expect((await a.state())?.counts).toMatchObject({ registered: 0, duplicates: 1 });
    });

    it('selects only due monitored owners, persists restart timing and never reads or approves content', async () => {
      const due = await setup();
      await setup({}, { monitoringApproval: undefined });
      await setup({}, { status: 'reconnect_required' });
      await setup({ senderEmails: [] });
      await setup({}, { syncState: { nextRunAt: new Date(Date.now() + 3600000) } });
      const noHousehold = await setup();
      await HouseholdModel.deleteOne({ _id: noHousehold.household.id });
      expect(await run()).toMatchObject({ completed: 1, skipped: 1 });
      expect(list).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledTimes(1);
      expect(get.mock.calls[0][0]).toEqual({
        userId: 'me', id: 'm1', format: 'metadata', metadataHeaders: ['From'],
        fields: 'id,internalDate,labelIds,payload(headers(name,value))'
      });
      const source = await SourceModel.findOne({ householdId: due.household.id })
        .select('+gmail +text +attachments +contentApproval').lean().orFail();
      for (const key of ['contentApproval', 'text', 'attachments']) expect(source).not.toHaveProperty(key);
      expect(source.gmail?.parts).toBeUndefined();
      const state = await due.state();
      expect(state?.nextRunAt!.getTime()).toBeGreaterThanOrEqual(Date.now() + 60000);
      expect(await due.status()).toMatchObject({ sync: { workerEnabled: true, trigger: 'automatic', registered: 1 } });
      expect((await run()).selected).toBe(0);
      vi.setSystemTime(state!.nextRunAt!);
      expect((await run()).completed).toBe(1);
      expect(await due.records()).toHaveLength(1);
      expect((await due.state())?.counts?.duplicates).toBe(1);
      expect(await GmailConnectionModel.collection.indexExists('gmail_monitoring_due')).toBe(true);
    });

    it('gives another mailbox the next slice and resumes the pinned page only when due', async () => {
      vi.stubEnv('GMAIL_SYNC_MAX_PAGES', '1');
      const large = await setup();
      const small = await setup();
      list.mockResolvedValueOnce(page(['first'], 'continue'));
      expect((await run({ batchSize: 1 })).partial).toBe(1);
      const pending = await large.state();
      expect(pending?.cursor?.pageToken).toBe('continue');
      expect((await run({ batchSize: 1 })).completed).toBe(1);
      expect(await small.records()).toHaveLength(1);
      expect((await run()).selected).toBe(0);
      vi.setSystemTime(pending!.nextRunAt!);
      await run();
      expect(list.mock.calls.at(-1)?.[0].pageToken).toBe('continue');
      expect((await large.state())?.checkpointAt).toEqual(pending?.cursor?.until);
    });

    it('shares an atomic lease with other instances and manual sync in both directions', async () => {
      const a = await setup();
      list.mockImplementationOnce(async () => {
        expect(await a.run()).toEqual({ status: 'busy' });
        expect((await run()).selected).toBe(0);
        return page(['m1']);
      });
      await Promise.all([run(), run()]);
      expect(list).toHaveBeenCalledTimes(1);
      vi.setSystemTime((await a.state())!.nextRunAt!);
      list.mockImplementationOnce(async () => {
        expect((await run()).selected).toBe(0);
        return page(['m1']);
      });
      expect((await a.run()).status).toBe('ok');
      expect(list).toHaveBeenCalledTimes(2);
      expect((await run()).selected).toBe(0);
    });

    it('recovers an expired lease but rejects stale results after another instance takes over', async () => {
      const a = await setup({}, { syncState: { lease: { id: 'expired', expiresAt: new Date(1) } } });
      get.mockImplementationOnce(async () => {
        vi.setSystemTime(Date.now() + 90000);
        expect((await run()).completed).toBe(1);
        return message('m1');
      });
      list.mockResolvedValueOnce(page(['m1'])).mockResolvedValueOnce(page(['replacement']));
      await run();
      const rows = await a.records();
      expect(rows.map(row => row.gmail?.messageId)).toEqual(['replacement']);
      expect((await a.state())?.counts?.registered).toBe(1);
    });

    it('finds delayed indexing within the lookback but never before the approval boundary', async () => {
      const a = await setup();
      list.mockResolvedValueOnce(page([]));
      await run();
      const checkpoint = (await a.state())!.checkpointAt!;
      vi.setSystemTime(checkpoint.getTime() + 10 * 60000);
      list.mockResolvedValueOnce(page(['delayed', 'before']));
      get.mockImplementation(async ({ id }) => message(id, sender, [], id === 'before' ? boundary - 1 : boundary));
      await run();
      expect((await a.records()).map(row => row.gmail?.messageId)).toEqual(['delayed']);
      expect(list.mock.calls[1][0].q).toContain('after:' + Math.ceil(boundary / 1000));
      const latest = (await a.state())!.checkpointAt!;
      vi.setSystemTime(latest.getTime() + 600000);
      await run({ lookbackMs: 120000 });
      expect(list.mock.calls.at(-1)?.[0].q).toContain('after:' + Math.floor((latest.getTime() - 120000) / 1000));
    });

    it('persists Retry-After, backs off once per slice and pauses exhausted retries until manual success', async () => {
      const a = await setup();
      await run();
      const initial = await a.state();
      vi.setSystemTime(initial!.nextRunAt!);
      const earliest = Date.now() + 180000;
      list.mockRejectedValueOnce({ response: { status: 429, headers: new Headers({ 'retry-after': '180' }) } });
      await run({ retryLimit: 1 });
      const limited = await a.state();
      expect(limited?.retryAt?.getTime()).toBe(earliest);
      expect(limited?.nextRunAt?.getTime()).toBeGreaterThanOrEqual(earliest);
      expect(limited?.checkpointAt).toEqual(initial?.checkpointAt);
      expect(await a.run()).toEqual({ status: 'rate_limited' });
      expect((await run()).selected).toBe(0);
      vi.setSystemTime(limited!.nextRunAt!);
      list.mockRejectedValueOnce(failure(503));
      await run({ retryLimit: 1 });
      expect(list).toHaveBeenCalledTimes(3);
      expect(await a.status()).toMatchObject({ sync: { failureCount: 2, paused: true, failure: 'provider_unavailable' } });
      expect((await run()).selected).toBe(0);
      expect((await a.run()).status).toBe('ok');
      expect((await a.state())?.failureCount).toBe(0);
      expect((await a.state())?.nextRunAt).toBeInstanceOf(Date);
    });

    it('refreshes tokens and distinguishes permanent configuration errors, invalid grants and lost permissions', async () => {
      const fresh = await setup({}, { accessTokenExpiresAt: new Date(1) });
      await run();
      expect(refresh).toHaveBeenCalledTimes(1);
      expect((await fresh.state())?.counts?.registered).toBe(1);
      const broken = await setup({}, { accessTokenExpiresAt: new Date(1) });
      refresh.mockRejectedValueOnce({ response: { status: 401, data: { error: 'invalid_client' } } });
      await run();
      expect(await broken.status()).toMatchObject({ sync: { paused: true, failure: 'configuration' } });
      const revoked = await setup({}, { accessTokenExpiresAt: new Date(1) });
      refresh.mockRejectedValueOnce({ response: { status: 400, data: { error: 'invalid_grant' } } });
      await run();
      expect(await revoked.status()).toMatchObject({ sync: { status: 'reconnect_required', failure: 'authorization' } });
      const denied = await setup();
      list.mockRejectedValueOnce(failure(403));
      await run();
      expect(await denied.status()).toMatchObject({ sync: { status: 'reconnect_required', failure: 'insufficient_permissions' } });
      expect(await denied.state()).toBeUndefined();
      expect((await run()).selected).toBe(0);
    });

    it.each(['disable', 'disconnect', 'change', 'delete', 'abort'])('stops publication on %s during a worker read', async action => {
      const a = await setup();
      const abort = new AbortController();
      if (action === 'delete') {
        await mongoose.connection.collection(UserModel.collection.name).insertOne({ _id: new Types.ObjectId(a.owner) });
      }
      get.mockImplementationOnce(async () => {
        if (action === 'disable') await updateGmailMonitoring(a.owner, a.id, { enabled: false });
        if (action === 'disconnect') await disconnectGmailConnection(a.owner, a.id);
        if (action === 'change') await updateGmailPreferences(a.owner, a.id, { ...base, blockedSenderEmails: ['other@example.test'] });
        if (action === 'abort') abort.abort();
        if (action === 'delete') {
          await mongoose.connection.transaction(async session => {
            const ops = createMongoOperations(session);
            const owner = new Types.ObjectId(a.owner);
            await ops.deleteAccountData(owner);
            await ops.deleteOwnedHousehold(a.household._id, owner);
          });
        }
        return message('m1');
      });
      await run({ retryLimit: 0 }, abort.signal);
      expect(await a.records()).toHaveLength(0);
      if (action === 'delete' || action === 'disconnect') {
        expect(await GmailConnectionModel.exists({ _id: a.id })).toBeNull();
      } else {
        const state = await a.state();
        expect(state?.checkpointAt).toBeUndefined();
        expect(state?.lease).toBeUndefined();
        if (action === 'abort') {
          expect(state).toMatchObject({ lastFailure: 'interrupted', failureCount: 0, nextRunAt: expect.any(Date) });
          expect(state?.paused).not.toBe(true);
        }
      }
    });
  });
});
