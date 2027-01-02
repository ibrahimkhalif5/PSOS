import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import express from 'express';
import mongoose, { Types } from 'mongoose';
import { UserModel } from '../models/User.js';
import { createMongoOperations } from './accountDeletion.js';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuthorizedFrontendOrigin } from '../config/env.js';
import { GmailConnectionModel } from '../models/GmailConnection.js';
import { HouseholdModel } from '../models/Household.js';
import { HouseholdMembershipModel } from '../models/HouseholdMembership.js';
import { SourceModel } from '../models/Source.js';
import { StorageObjectModel } from '../models/StorageObject.js';
import { sourcesRouter } from '../routes/sources.js';
import { useIsolatedReplicaSet } from '../test/isolatedReplicaSet.js';
import { samplePdf } from '../test/uploadFixtures.js';
import { formats } from '../validation/upload.js';
import { updateGmailPreferences } from './gmailConnections.js';
import { monitoringPolicyVersion } from './gmailEligibility.js';
import { updateGmailMonitoring } from './gmailMonitoring.js';
import { persistGmailSource } from './gmailSources.js';
import { createManualSource } from './sources.js';

const { get, attachment, scan } = vi.hoisted(() => ({ get: vi.fn(), attachment: vi.fn(), scan: vi.fn() }));
vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: class {
      transporter = { interceptors: { request: { add: vi.fn() } } };
      setCredentials() {}
    } },
    gmail: () => ({ users: { messages: { get, attachments: { get: attachment } } } })
  }
}));
vi.mock('./gmailTokenEncryption.js', () => ({ decryptGmailToken: () => 'synthetic' }));
vi.mock('../config/env.js', () => ({
  getGmailOAuthConfiguration: () => ({}),
  getAuthorizedFrontendOrigin: () => 'http://localhost:5173',
  GmailOAuthConfigurationError: class extends Error {}
}));

const origin = getAuthorizedFrontendOrigin();
const base = '/api/sources';
const messageId = 'provider-message-private';
const senderEmail = 'sender@example.test';
const scope = {
  senderEmails: [senderEmail], labelIds: [], blockedSenderEmails: [], blockedLabelIds: ['Blocked']
};
const metadata = {
  id: messageId, internalDate: '2000', labelIds: [], payload: { headers: [{ name: 'From', value: senderEmail }] }
};
const pdf = samplePdf();
const encoded = (value: Buffer) => ({ size: value.length, data: value.toString('base64url') });
const notice = 'Synthetic private notice';
const first = { mimeType: 'application/pdf', filename: '../private.pdf', partId: '1', body: encoded(pdf) };
const second = { ...first, filename: 'notice.pdf', partId: '2', body: { attachmentId: 'provider-attachment-private', size: pdf.length } };
function full(parts: unknown[] = [first, second]) {
  return { id: messageId, labelIds: [], payload: { mimeType: 'multipart/mixed', parts: [
    { mimeType: 'text/plain', body: encoded(Buffer.from(notice)) }, ...parts
  ] } };
}
function response(value: unknown, status = 200) {
  return { status, data: Readable.from([Buffer.from(JSON.stringify(value))]) };
}
function api(userId: string, scanner = true) {
  const app = express();
  app.use(express.json());
  if (scanner) app.locals.gmailScanner = { scan };
  app.use((req, _res, next) => { Object.assign(req, { session: { userId } }); next(); });
  app.use(base, sourcesRouter);
  return request(app);
}
async function setup() {
  const user = new Types.ObjectId();
  const userId = String(user);
  const household = await HouseholdModel.create({ ownerUserId: user });
  const householdId = String(household._id);
  const connection = await GmailConnectionModel.create({
    user, email: userId + '@example.test', encryptedAccessToken: 'synthetic',
    ...scope, monitoringRevision: 2, monitoringApproval: {
      ...scope, householdId, approvedBy: user, approvedAt: new Date(1000),
      approvedRevision: 2, policyVersion: monitoringPolicyVersion
    }
  });
  const connectionId = String(connection._id);
  const context = { ownerUserId: userId, connectionId, householdId, revision: 2 };
  expect(await persistGmailSource(context, { messageId, senderEmail, labelIds: [], receivedAt: new Date(2000) }))
    .toEqual({ status: 'created' });
  const source = await SourceModel.findOne({ householdId }).orFail();
  const url = base + '/' + source.id;
  const client = api(userId);
  const approval = (contentApproved = true) => client.post(url + '/content-approval').set('Origin', origin).send({ contentApproved });
  const open = () => client.get(url + '/content').set('Origin', origin);
  return { client, userId, connectionId, householdId, context, url, approval, open };
}

describe.skipIf(!process.env.PARENTSOS_TEST_MONGOD)('Gmail content with disposable MongoDB and controlled provider streams', () => {
  useIsolatedReplicaSet();
  beforeAll(async () => {
    await Promise.all([SourceModel.init(), GmailConnectionModel.init(), HouseholdModel.init(), StorageObjectModel.init()]);
  });
  beforeEach(() => {
    get.mockReset().mockImplementation(async ({ format }) => response(format === 'metadata' ? metadata : full()));
    attachment.mockReset().mockImplementation(async () => response(encoded(pdf)));
    scan.mockReset().mockImplementation(async (stream: Readable) => {
      expect(await buffer(stream)).toEqual(pdf);
      return 'clean';
    });
  });

  it('paginates mixed sources, keeps metadata private, requires explicit approval and supports withdrawal', async () => {
    const a = await setup();
    await createManualSource(a.householdId, a.userId, { kind: 'note', text: 'manual', submissionApproved: true });
    const page = await a.client.get(base + '?limit=1').expect(200);
    const next = await a.client.get(base).query({ cursor: page.body.data.nextCursor, limit: 1 }).expect(200);
    const rows = [...page.body.data.sources, ...next.body.data.sources];
    expect(rows.map(row => row.kind).sort()).toEqual(['gmail_email', 'note']);
    const detail = await a.client.get(a.url).expect(200);
    expect(detail.body.data.source).toMatchObject({ kind: 'gmail_email', connectionId: a.connectionId, contentApproved: false, availability: 'referenced' });
    expect(JSON.stringify([rows, detail.body])).not.toMatch(/provider-|attachmentId|mailbox|private|revision|example|approvalRevision|subject|snippet/i);
    await a.open().expect(403);
    await a.client.post(a.url + '/content-approval').send({ contentApproved: true }).expect(403);
    await a.client.post(a.url + '/content-approval').set('Origin', origin).send({ contentApproved: true, userId: a.userId }).expect(400);
    await a.client.get(a.url + '/content-approval').expect(404);
    expect(get).not.toHaveBeenCalled();
    await a.approval().expect(200);
    expect((await a.client.get(a.url)).body.data.source.contentApproved).toBe(true);
    expect(get).not.toHaveBeenCalled();
    const opened = await a.open().expect(200);
    expect(opened.body.data.content.text).toBe(notice);
    expect(opened.body.data.content.display).toMatchObject({ subject: null, senderName: null, senderEmail, sentAt: null });
    expect(opened.text).not.toMatch(/provider-|revision|data:|private.pdf/);
    expect(opened.headers['cache-control']).toBe('no-store');
    expect(get.mock.calls.map(([params]) => params.format)).toEqual(['metadata', 'full', 'metadata']);
    for (const [params, options] of get.mock.calls) {
      expect(params.id).toBe(messageId);
      expect(params.fields).not.toMatch(/snippet|raw|threadId/);
      expect(options.responseType).toBe('stream');
      expect(options.validateStatus(500)).toBe(true);
    }
    expect(attachment).not.toHaveBeenCalled();
    expect(scan).not.toHaveBeenCalled();
    const stored = await SourceModel.findOne({ householdId: a.householdId }).select('+gmail +contentApproval +text +attachments').lean();
    expect(JSON.stringify(stored)).not.toMatch(/Synthetic private|notice.pdf|provider-attachment|private.pdf|base64|attachment-1/);
    expect(await StorageObjectModel.countDocuments({ householdId: a.householdId })).toBe(0);
    await a.approval(false).expect(200);
    await a.open().expect(403);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('returns only approved top-level display fields without storing them or fetching more data', async () => {
    const a = await setup();
    const headers = [
      { name: 'SUBJECT', value: '=?UTF-8?Q?School_=E2=80=93_notice?=' },
      { name: 'From', value: '=?UTF-8?Q?Maple_School?= <SENDER@example.test>' },
      { name: 'Date', value: 'Mon, 11 Jan 2027 08:15:00 -0500 (EST)' },
      { name: 'To', value: 'recipient@example.test' }, { name: 'X-Private', value: 'secret-header' }
    ];
    get.mockImplementation(async ({ format }) => {
      if (format === 'metadata') return response(metadata);
      const msg = full();
      return response({ ...msg, payload: { ...msg.payload, headers } });
    });
    const denied = await a.open().expect(403);
    expect(denied.text).not.toMatch(/display|subject|sender|example/i);
    expect(get).not.toHaveBeenCalled();
    await a.approval().expect(200);
    const result = await a.open().expect(200);
    expect(result.body.data.content.display).toEqual({
      subject: 'School \u2013 notice', senderName: 'Maple School', senderEmail,
      sentAt: '2027-01-11T13:15:00.000Z', receivedAt: new Date(2000).toISOString(), matchedBy: 'sender'
    });
    expect(result.text).not.toMatch(/recipient|secret-header|provider-|headers|labelIds/);
    expect(get.mock.calls.map(([p]) => p.format)).toEqual(['metadata', 'full', 'metadata']);
    const list = await a.client.get(base).expect(200);
    const detail = await a.client.get(a.url).expect(200);
    const stored = await SourceModel.collection.findOne({ householdId: new Types.ObjectId(a.householdId) });
    expect(JSON.stringify([list.body, detail.body, stored])).not.toMatch(/subject|Maple|@example|secret-header|senderName|sentAt/);
    await a.approval(false).expect(200);
    await a.open().expect(403);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('discards display data if approval is withdrawn during the FULL read', async () => {
    const a = await setup();
    await a.approval().expect(200);
    get.mockImplementation(async ({ format }) => {
      if (format === 'metadata') return response(metadata);
      await a.approval(false).expect(200);
      const msg = full();
      return response({ ...msg, payload: { ...msg.payload, headers: [{ name: 'Subject', value: 'Private notice' }] } });
    });
    const denied = await a.open().expect(409);
    expect(denied.body.error.code).toBe('GMAIL_ACCESS_CHANGED');
    expect(denied.text).not.toMatch(/notice|display|sender|example/i);
  });

  it('hides a foreign source from other owners, accepted co-parents and other accounts', async () => {
    const a = await setup();
    const b = await setup();
    await a.approval().expect(200);
    await b.client.get(a.url).expect(404);
    await b.client.get(a.url + '/content').expect(404);
    await b.client.post(a.url + '/content-approval').set('Origin', origin).send({ contentApproved: true }).expect(404);
    const coparent = new Types.ObjectId();
    await HouseholdMembershipModel.create({
      householdId: a.householdId, userId: coparent, invitedBy: a.userId,
      invitationId: new Types.ObjectId(), status: 'accepted', invitedAt: new Date(), acceptedAt: new Date()
    });
    await api(String(coparent)).get(a.url + '/content').expect(403);
    await api(String(coparent)).get(base).expect(403);
    await persistGmailSource(a.context, { messageId: 'another', senderEmail, labelIds: [], receivedAt: new Date(2000) });
    const other = await SourceModel.findOne({ householdId: a.householdId, 'gmail.messageId': 'another' }).orFail();
    await a.client.get(base + '/' + other.id + '/content').expect(403);
    await GmailConnectionModel.deleteOne({ _id: a.connectionId });
    await a.open().expect(404);
    expect((await a.client.get(base)).body.data.sources).toEqual([]);
    expect(get).not.toHaveBeenCalled();
  });

  it('invalidates prior approval on a preference revision and blocks newly excluded metadata before FULL', async () => {
    const a = await setup();
    await a.approval().expect(200);
    get.mockImplementationOnce(async () => response({ ...metadata, labelIds: ['Blocked'] }));
    await a.open().expect(409);
    expect(get).toHaveBeenCalledTimes(1);
    await updateGmailPreferences(a.userId, a.connectionId, { ...scope, blockedSenderEmails: ['new@example.test'] });
    await a.open().expect(404);
    await a.client.get(a.url).expect(404);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('downloads the 832-byte F1 PDF when Gmail changes the external ID between content and download', async () => {
    const a = await setup();
    await a.approval().expect(200);
    const bytes = samplePdf('KAN83');
    scan.mockImplementationOnce(async (stream: Readable) => {
      expect(await buffer(stream)).toEqual(bytes);
      return 'clean';
    });
    const handles = ['provider-first', 'provider-current'];
    get.mockImplementation(async ({ format }) => {
      if (format === 'metadata') return response(metadata);
      return response({ id: messageId, labelIds: [], payload: {
        partId: '', mimeType: 'multipart/mixed', parts: [
          { partId: '0', mimeType: 'multipart/alternative', parts: [
            { partId: '0.0', mimeType: 'text/plain', body: encoded(Buffer.from('KAN-83 synthetic notice')) }
          ] },
          { partId: '1', mimeType: 'application/pdf', filename: 'kan83-test.pdf',
            headers: [{ name: 'Content-Disposition', value: 'attachment; filename="kan83-test.pdf"' }],
            body: { attachmentId: handles.shift(), size: bytes.length, data: '' } }
        ]
      } });
    });
    attachment.mockImplementationOnce(async ({ id }) =>
      id === 'provider-current' ? response(encoded(bytes)) : response({}, 404));
    const opened = await a.open().expect(200);
    const [file] = opened.body.data.content.attachments;
    expect(file).toMatchObject({ id: expect.stringMatching(/^g_[a-f0-9]{32}$/), displayName: 'kan83-test.pdf',
      contentType: 'application/pdf', sizeBytes: 832, status: 'unverified' });
    expect(opened.text).not.toContain('provider-first');
    expect(attachment).not.toHaveBeenCalled();
    const result = await a.client.get(a.url + '/attachments/' + file.id + '/download');
    expect(result.status).toBe(200);
    expect(attachment).toHaveBeenCalledExactlyOnceWith({
      userId: 'me', messageId, id: 'provider-current', fields: 'size,data'
    }, expect.anything());
    expect(scan).toHaveBeenCalledOnce();
    expect(result.body).toEqual(bytes);
  });

  it('downloads only the selected inline or separate attachment, with safe headers and a clean scan', async () => {
    const a = await setup();
    await a.approval().expect(200);
    const opened = await a.open().expect(200);
    const [inline, external] = opened.body.data.content.attachments;
    expect(inline).toMatchObject({ displayName: 'attachment-1.pdf', status: 'unverified' });
    expect(inline.id).toMatch(/^g_[a-f0-9]{32}$/);
    const download = (id: string) => a.url + '/attachments/' + id + '/download';
    await api(a.userId, false).get(download(inline.id)).expect(503);
    const result = await a.client.get(download(inline.id)).expect(200);
    expect(result.body).toEqual(pdf);
    expect(result.headers['content-disposition']).toContain('attachment-1.pdf');
    expect(result.headers['content-type']).toBe('application/pdf');
    expect(result.headers['x-content-type-options']).toBe('nosniff');
    expect(result.headers['cache-control']).toBe('no-store');
    expect(attachment).not.toHaveBeenCalled();
    await a.client.get(download(external.id)).expect(200);
    expect(attachment).toHaveBeenCalledTimes(1);
    expect(scan).toHaveBeenCalledTimes(2);
    attachment.mockImplementationOnce(async () => response({}, 404));
    const missing = await a.client.get(download(external.id)).expect(404);
    expect(missing.body.error.code).toBe('ATTACHMENT_NOT_FOUND');
    expect(missing.text).not.toContain('provider-attachment-private');
    await a.client.get(download('g_' + '0'.repeat(32))).expect(404);
    expect(scan).toHaveBeenCalledTimes(2);
    await a.approval(false).expect(200);
    await a.client.get(download(external.id)).expect(403);
    expect(attachment).toHaveBeenCalledTimes(2);
  });

  it('rejects encrypted and malformed files, infected content and scanner errors independently', async () => {
    const a = await setup();
    const encrypted = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.from('EncryptedPackage', 'utf16le')]);
    const parts = [first, { ...first, filename: 'bad.pdf', body: encoded(Buffer.from('invalid')) },
      { filename: 'private.xlsx', mimeType: formats.xlsx, body: encoded(encrypted) },
      { filename: 'test.exe', mimeType: 'application/octet-stream', body: encoded(pdf) }];
    get.mockImplementation(async ({ format }) => response(format === 'metadata' ? metadata : full(parts)));
    await a.approval().expect(200);
    const opened = await a.open().expect(200);
    const download = (index: number) => a.client.get(a.url + '/attachments/' +
      opened.body.data.content.attachments[index].id + '/download');
    await download(1).expect(422);
    expect((await download(2).expect(422)).body.error.code).toBe('FILE_PASSWORD_PROTECTED');
    await download(3).expect(415);
    expect(scan).not.toHaveBeenCalled();
    scan.mockResolvedValueOnce('rejected').mockResolvedValueOnce('error');
    expect((await download(0).expect(422)).body.error.code).toBe('FILE_UNSAFE');
    expect((await download(0).expect(503)).body.error.code).toBe('SCANNER_UNAVAILABLE');
  });

  it.each(['withdraw', 'disable', 'disconnect', 'delete', 'provider-revoke'])('withholds bytes after %s during scanning', async change => {
    const a = await setup();
    await a.approval().expect(200);
    const opened = await a.open().expect(200);
    scan.mockImplementationOnce(async () => {
      if (change === 'withdraw') await a.approval(false).expect(200);
      if (change === 'disable') await updateGmailMonitoring(a.userId, a.connectionId, { enabled: false });
      if (change === 'disconnect') await GmailConnectionModel.deleteOne({ _id: a.connectionId });
      if (change === 'delete') {
        const owner = new Types.ObjectId(a.userId);
        await UserModel.collection.insertOne({ _id: owner });
        await mongoose.connection.transaction(async session => {
          const operations = createMongoOperations(session);
          expect(await operations.deleteAccountData(owner)).toBe(true);
          await operations.deleteOwnedHousehold(new Types.ObjectId(a.householdId), owner);
        });
      }
      if (change === 'provider-revoke') get.mockImplementationOnce(async () => response({}, 401));
      return 'clean';
    });
    const result = await a.client.get(a.url + '/attachments/' + opened.body.data.content.attachments[0].id + '/download').expect(409);
    expect(result.headers['content-disposition']).toBeUndefined();
    expect(result.text).not.toContain(notice);
    if (change === 'provider-revoke') {
      expect(await GmailConnectionModel.findById(a.connectionId).select('+reconnectReason').lean())
        .toMatchObject({ status: 'reconnect_required', reconnectReason: 'authorization' });
    }
  });

  it('separates deleted messages, temporary errors, quota and bounded streaming failures', async () => {
    const a = await setup();
    await a.approval().expect(200);
    get.mockImplementationOnce(async () => response({}, 404));
    await a.open().expect(410);
    get.mockImplementationOnce(async () => response({}, 429));
    await a.open().expect(429);
    get.mockImplementationOnce(async () => ({ ...response({}, 503), headers: { 'retry-after': '30' } }));
    const calls = get.mock.calls.length;
    await a.open().expect(502);
    expect(get).toHaveBeenCalledTimes(calls + 1);
    get.mockImplementation(async () => response({ error: { message: notice } }, 503));
    expect((await a.open().expect(502)).text).not.toContain(notice);
    get.mockImplementationOnce(async () => response(metadata)).mockImplementationOnce(async () => ({
      status: 200, data: Readable.from([Buffer.alloc(7 * 1024 * 1024), Buffer.alloc(6 * 1024 * 1024)])
    }));
    await a.open().expect(413);
    expect(attachment).not.toHaveBeenCalled();
    expect((await GmailConnectionModel.findById(a.connectionId))?.status).toBe('connected');
  });
});
