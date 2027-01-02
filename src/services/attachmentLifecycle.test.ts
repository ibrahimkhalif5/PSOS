import { createHash } from 'node:crypto';
import { useIsolatedReplicaSet } from '../test/isolatedReplicaSet.js';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import mongoose, { Types } from 'mongoose';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel } from '../models/Source.js';
import { StorageObjectModel } from '../models/StorageObject.js';
import { LocalStorage } from '../storage/localStorage.js';
import { StorageCollision } from '../storage/fileStorage.js';
import { validateManualSource } from '../validation/source.js';
import { createMongoOperations } from './accountDeletion.js';
import { AttachmentLifecycle, type MalwareScanner } from './attachmentLifecycle.js';
import { reconcileStorage } from './storageCleanup.js';
import { logger } from '../lib/logger.js';
import express from 'express';
import request from 'supertest';
import sharp from 'sharp';
import { sourcesRouter } from '../routes/sources.js';
import { SourceFiles } from './sourceFiles.js';
import { formats } from '../validation/upload.js';
import { samplePdf, sampleWorkbook } from '../test/uploadFixtures.js';
import { fileLimit } from '../storage/fileStorage.js';
import { getAuthorizedFrontendOrigin } from '../config/env.js';

const fileOnly = { kind: 'file', submissionApproved: true } as const;
const part = (key: string) => ({ key, displayName: 'schedule.xlsx', contentType: 'application/octet-stream' });
const data = Buffer.from('synthetic bytes');
const metadata = { size: data.length, sha256: createHash('sha256').update(data).digest('hex') };
const clean: MalwareScanner = { async scan(input) {
  expect(await buffer(input)).toEqual(data);
  return 'clean';
} };

it('keeps the JSON endpoint text-only and rejects empty file sources', async () => {
  const note = { kind: 'note', text: 'context', submissionApproved: true };
  expect(validateManualSource({ ...note, attachments: [] }).success).toBe(false);
  expect(validateManualSource(fileOnly).success).toBe(false);
  const invalid = new SourceModel({
    kind: 'file', text: 'extra', dedupeKey: 'test', householdId: new Types.ObjectId(),
    createdByUserId: new Types.ObjectId(), submissionApprovedAt: new Date()
  });
  await expect(invalid.validate()).rejects.toThrow(/attachments/);
});

// Opt in with an executable only. Never accept or read a database URI from the environment.
describe.skipIf(!process.env.PARENTSOS_TEST_MONGOD)('disposable single-member replica set', () => {
  let root: string;
  const replicaRoot = useIsolatedReplicaSet();
  let storage: LocalStorage;
  let uploads: AttachmentLifecycle;
  beforeAll(async () => {
    root = replicaRoot();
    storage = await LocalStorage.create(join(root, 'objects'));
    uploads = new AttachmentLifecycle(storage);
    await Promise.all([HouseholdModel.init(), StorageObjectModel.init(), SourceModel.init()]);
  }, 35000);

  async function household() {
    const userId = new Types.ObjectId();
    const record = await HouseholdModel.create({ ownerUserId: userId });
    return { householdId: record.id as string, userId: userId.toString() };
  }
  type Owner = Awaited<ReturnType<typeof household>>;
  const origin = getAuthorizedFrontendOrigin();
  const route = '/api/sources/upload';
  const scanned: MalwareScanner = { async scan(input) { await buffer(input); return 'clean'; } };
  function api(owner?: Owner, scanner = scanned) {
    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.locals.sourceFiles = new SourceFiles(storage, scanner);
    app.use((req, _res, next) => {
      Object.assign(req, { session: { userId: owner?.userId } });
      next();
    });
    app.use('/api/sources', sourcesRouter);
    return request(app);
  }
  const picture = () => sharp({ create: { width: 8, height: 8, channels: 3, background: 'blue' } });
  if (process.env.PARENTSOS_TEST_KAN82_RUNNER === '1') {
    it('runs the local KAN-82 collection with real pacing and isolated scanner results', async () => {
      vi.stubEnv('FRONTEND_ORIGIN', 'http://localhost:5173');
      try {
        const { runUploadCollection } = await import('../test/kan82Runner.js');
        await runUploadCollection(root, api(await household()), api());
      } finally {
        vi.unstubAllEnvs();
      }
    }, 270_000);
  }
  const stage = (owner: Owner) => uploads.stage(owner, metadata, Readable.from(data));
  async function ready(owner: Owner) {
    const key = await stage(owner);
    expect(await uploads.scan(owner, key, clean)).toBe('clean');
    return key;
  }
  function remove(owner: Owner, rollback = false) {
    return mongoose.connection.transaction(async session => {
      await createMongoOperations(session).deleteOwnedHousehold(
        new Types.ObjectId(owner.householdId), new Types.ObjectId(owner.userId)
      );
      if (rollback) throw new Error('rollback');
    });
  }

  it('handles all five modes, file-first approval, duplicate races and authorized downloads', async () => {
    const owner = await household();
    const client = api(owner);
    const other = api(await household());
    const png = await picture().png().toBuffer();
    const jpeg = await picture().jpeg().toBuffer();
    const upload = () => client.post(route).set('Origin', origin)
      .attach('files', png, 'notice.png').field('kind', 'file').field('title', 'Schedule')
      .field('submissionApproved', 'true');
    const created = await upload().expect(201);
    const source = created.body.data.source;
    expect(source).toMatchObject({ kind: 'file', title: 'Schedule', processingStatus: 'not_started' });
    expect(source.attachments[0].originalFilename).toBe('notice.png');
    expect(JSON.stringify(source)).not.toMatch(/storageKey|claim|sha256|provider|version|householdId/);
    await upload().expect(409);
    const path = '/api/sources/' + source.id;
    const download = path + '/attachments/' + source.attachments[0].id + '/download';
    const result = await client.get(download).expect(200);
    expect(result.body).toEqual(png);
    expect(result.headers['content-type']).toBe(formats.png);
    expect(result.headers['content-disposition']).toMatch(/^attachment; filename="?notice\.png"?$/);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.headers['x-content-type-options']).toBe('nosniff');
    await other.get(download).expect(404);
    await other.get(path).expect(404);
    await client.get(download.replace(source.attachments[0].id, owner.householdId)).expect(404);
    await api().get(download).expect(401);
    for (const kind of ['note', 'typed_document']) {
      const text = 'parent context\r\nsecond line';
      await client.post('/api/sources').set('Origin', origin).send({ kind, text, submissionApproved: true }).expect(201);
      const submit = client.post(route).set('Origin', origin).field('submissionApproved', 'true')
        .field('kind', kind).field('text', text);
      if (kind === 'note') submit.attach('files', jpeg, 'photo.jpg').attach('files', samplePdf(), 'sample.pdf');
      else submit.attach('files', sampleWorkbook(), { filename: 'schedule.xlsx', contentType: formats.xlsx });
      const response = await submit.expect(201);
      expect(response.body.data.source.text).toBeUndefined();
      const detail = await client.get('/api/sources/' + response.body.data.source.id).expect(200);
      expect(detail.body.data.source.text).toBe(text);
      expect(detail.body.data.source.attachments.length).toBe(kind === 'note' ? 2 : 1);
    }
    const list = (await client.get('/api/sources').expect(200)).body.data.sources;
    expect(list.map((s: { attachmentCount: number }) => s.attachmentCount).sort()).toEqual([0, 0, 1, 1, 2]);
    expect(JSON.stringify(list)).not.toContain('notice.png');
    await StorageObjectModel.updateOne({ sourceId: source.id }, { scanStatus: 'pending' });
    await client.get(download).expect(404);
  }, 20000);

  it('rejects origin, session, injected fields, missing consent and invalid files before storage', async () => {
    const owner = await household();
    const client = api(owner);
    const png = await picture().png().toBuffer();
    const start = () => client.post(route).set('Origin', origin).attach('files', png, 'test.png').field('kind', 'file');
    await api().post(route).set('Origin', origin).expect(401);
    await client.post(route).expect(403);
    await client.post(route).set('Origin', 'https://invalid.example').expect(403);
    expect((await start().expect(400)).body.error.code).toBe('APPROVAL_REQUIRED');
    await start().field('submissionApproved', 'TRUE').expect(400);
    for (const key of ['householdId', 'userId', 'storageKey', 'scanStatus', 'processingStatus', 'kind']) {
      await start().field('submissionApproved', 'true').field(key, 'invalid').expect(400);
    }
    await start().field('submissionApproved', 'true').attach('files', data, 'bad.png').expect(422);
    await start().field('submissionApproved', 'true').attach('files', data, 'bad.txt').expect(415);
    expect(await StorageObjectModel.exists({ householdId: owner.householdId })).toBeNull();
    await start().expect(429);
  });

  it('caps count, individual size and combined multipart size', async () => {
    const owner = await household();
    const client = api(owner);
    const start = () => client.post(route).set('Origin', origin).field('kind', 'file').field('submissionApproved', 'true');
    const tooMany = start();
    for (let i = 0; i < 4; i++) tooMany.attach('files', data, 'file.png');
    await tooMany.expect(413);
    await start().attach('files', Buffer.alloc(fileLimit + 1), 'file.png').expect(413);
    const atLimit = Buffer.alloc(fileLimit);
    await start().attach('files', atLimit, 'a.png').attach('files', atLimit, 'b.png').expect(413);
    expect(await StorageObjectModel.exists({ householdId: owner.householdId })).toBeNull();
  });

  it('queues every object on a second scan failure and never publishes a partial submission', async () => {
    const png = await picture().png().toBuffer();
    for (const verdict of ['rejected', 'error'] as const) {
      const owner = await household();
      let calls = 0;
      const client = api(owner, { async scan(input) {
        await buffer(input);
        return ++calls === 1 ? 'clean' : verdict;
      } });
      const response = await client.post(route).set('Origin', origin).field('kind', 'file')
        .field('submissionApproved', 'true').attach('files', png, 'a.png').attach('files', png, 'b.png')
        .expect(verdict === 'rejected' ? 422 : 503);
      expect(response.body.error.code).toBe(verdict === 'rejected' ? 'FILE_UNSAFE' : 'SCANNER_UNAVAILABLE');
      expect(await SourceModel.exists({ householdId: owner.householdId })).toBeNull();
      expect(await StorageObjectModel.countDocuments({ householdId: owner.householdId, state: 'cleanup' })).toBe(2);
      await reconcileStorage(storage);
      expect(await StorageObjectModel.exists({ householdId: owner.householdId })).toBeNull();
    }
  });

  it('aborts finalization on disconnect or household deletion during scanning', async () => {
    const png = await picture().png().toBuffer();
    for (const reason of ['disconnect', 'deletion']) {
      const owner = await household();
      const controller = new AbortController();
      const service = new SourceFiles(storage, { async scan(input) {
        await buffer(input);
        if (reason === 'disconnect') controller.abort();
        else await remove(owner);
        return 'clean';
      } });
      await expect(service.submit(owner, fileOnly, [{
        displayName: 'sample.png', bytes: png, contentType: formats.png
      }], controller.signal)).rejects.toThrow();
      expect(await SourceModel.exists({ householdId: owner.householdId })).toBeNull();
      expect(await StorageObjectModel.countDocuments({ householdId: owner.householdId, state: 'cleanup' })).toBe(1);
    }
    await reconcileStorage(storage);
  });

  it('withholds changed bytes and rechecks access after a concurrent deletion during download', async () => {
    const owner = await household();
    const client = api(owner);
    const png = await picture().png().toBuffer();
    const response = await client.post(route).set('Origin', origin).field('kind', 'file')
      .field('submissionApproved', 'true').attach('files', png, 'sample.png').expect(201);
    const source = response.body.data.source;
    const path = '/api/sources/' + source.id + '/attachments/' + source.attachments[0].id + '/download';
    const read = storage.read.bind(storage);
    const intercept = vi.spyOn(storage, 'read');
    try {
      intercept.mockResolvedValueOnce(Readable.from(Buffer.alloc(png.length)));
      const failed = await client.get(path).expect(503);
      expect(failed.body.error.code).toBe('STORAGE_UNAVAILABLE');
      expect(failed.headers['content-disposition']).toBeUndefined();
      intercept.mockImplementationOnce(async ref => {
        await remove(owner);
        return read(ref);
      });
      await client.get(path).expect(404);
    } finally {
      intercept.mockRestore();
    }
  });

  it('requires complete clean scans and blocks cross-household or unowned reservations', async () => {
    const owner = await household();
    const other = await household();
    await expect(stage({ ...owner, userId: other.userId })).rejects.toThrow('Household unavailable');
    const key = await stage(owner);
    await expect(uploads.finalize(owner, fileOnly, [part(key)])).rejects.toThrow();
    await expect(uploads.scan(other, key, clean)).rejects.toThrow();
    expect(await uploads.scan(owner, key, { scan: async () => 'clean' })).toBe('error');
    const rejected = await stage(owner);
    expect(await uploads.scan(owner, rejected, { scan: async () => 'rejected' })).toBe('rejected');
    const valid = await ready(owner);
    await expect(uploads.finalize(other, fileOnly, [part(valid)])).rejects.toThrow();
    await expect(uploads.finalize(owner, fileOnly, [{ ...part(valid), displayName: '../bad' }]))
      .rejects.toThrow();
    expect(await SourceModel.countDocuments({ householdId: owner.householdId })).toBe(0);
  });

  it('deduplicates concurrent submissions per household, keeping separate context and object keys', async () => {
    const owner = await household();
    const other = await household();
    const keys = [await ready(owner), await ready(owner)];
    const results = await Promise.all(keys.map(key => uploads.finalize(owner, fileOnly, [part(key)])));
    expect(results.map(result => result.status).sort()).toEqual(['created', 'duplicate']);
    const otherKey = await ready(other);
    expect((await uploads.finalize(other, fileOnly, [part(otherKey)])).status).toBe('created');
    expect(keys).not.toContain(otherKey);
    for (const kind of ['note', 'typed_document'] as const) {
      const context = { kind, text: 'team\r\ncontext', submissionApproved: true } as const;
      const result = await uploads.finalize(owner, context, [part(await ready(owner))]);
      expect(result.status).toBe('created');
      const source = await SourceModel.findOne({ householdId: owner.householdId, kind })
        .select('+text +attachments').lean();
      expect(source?.text).toBe(context.text);
      expect(source?.processingStatus).toBe('not_started');
      expect(source?.attachments?.[0].scanStatus).toBe('clean');
      expect((await uploads.finalize(owner, { ...context, text: 'team\ncontext' },
        [part(await ready(owner))])).status).toBe('duplicate');
    }
  });

  it('rolls back cleanup and source removal together, then revokes access before physical cleanup', async () => {
    const owner = await household();
    const key = await ready(owner);
    await uploads.finalize(owner, fileOnly, [part(key)]);
    await expect(remove(owner, true)).rejects.toThrow('rollback');
    const row = await StorageObjectModel.findById(key).orFail();
    expect(row.state).toBe('attached');
    expect(await SourceModel.exists({ _id: row.sourceId })).toBeTruthy();
    await remove(owner);
    expect(await SourceModel.exists({ _id: row.sourceId })).toBeNull();
    const ref = { key, claim: row.claim };
    expect(await storage.stat(ref)).toBeTruthy();
    await reconcileStorage(storage);
    expect(await storage.stat(ref)).toBeNull();
  });

  it('serializes household deletion against finalization and blocks late writes', async () => {
    const owner = await household();
    const key = await ready(owner);
    await Promise.all([remove(owner), uploads.finalize(owner, fileOnly, [part(key)])]);
    expect(await SourceModel.exists({ householdId: owner.householdId })).toBeNull();
    expect((await StorageObjectModel.findById(key))?.state).toBe('cleanup');

    const second = await household();
    const put = storage.put.bind(storage);
    const write = vi.spyOn(storage, 'put').mockImplementationOnce(async (ref, body) => {
      await remove(second);
      await reconcileStorage(storage);
      return put(ref, body);
    });
    await expect(stage(second)).rejects.toThrow('Upload cancelled');
    write.mockRestore();
    const job = await StorageObjectModel.findOne({ householdId: second.householdId }).orFail();
    expect(job.state).toBe('cleanup');
    await StorageObjectModel.updateOne({ _id: job.id }, { dueAt: new Date(0) });
    await reconcileStorage(storage);
    expect(await storage.stat({ key: job.id, claim: job.claim })).toBeNull();
  });

  it('never reclaims a collision, a referenced file or a different storage location', async () => {
    const owner = await household();
    const write = vi.spyOn(storage, 'put').mockRejectedValueOnce(new StorageCollision());
    await expect(stage(owner)).rejects.toThrow(StorageCollision);
    write.mockRestore();
    const collision = await StorageObjectModel.findOne({ householdId: owner.householdId }).orFail();
    expect(collision.state).toBe('failed');
    const key = await ready(owner);
    await uploads.finalize(owner, fileOnly, [part(key)]);
    const row = await StorageObjectModel.findById(key).orFail();
    await StorageObjectModel.updateOne({ _id: key }, { state: 'cleanup', dueAt: new Date(0) });
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    try {
      await reconcileStorage(storage);
      expect(await storage.stat({ key, claim: row.claim })).toBeTruthy();
      expect((await StorageObjectModel.findById(key))?.attempts).toBe(1);
    } finally {
      warn.mockRestore();
    }
  });

  it('recovers abandoned writes and expired leases, limits retries and preserves unrelated objects', async () => {
    const owner = await household();
    const key = await stage(owner);
    const live = await ready(owner);
    await uploads.finalize(owner, fileOnly, [part(live)]);
    const liveRow = await StorageObjectModel.findById(live).orFail();
    await StorageObjectModel.updateOne({ _id: key }, { state: 'pending', dueAt: new Date(0) });
    const foreign = await LocalStorage.create(join(root, 'other'));
    await reconcileStorage(foreign);
    expect((await StorageObjectModel.findById(key))?.state).toBe('pending');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const fail = vi.spyOn(storage, 'delete').mockRejectedValue(new Error('unavailable'));
    try {
      await reconcileStorage(storage);
      const first = await StorageObjectModel.findById(key).orFail();
      expect(first.attempts).toBe(1);
      expect(first.dueAt!.getTime()).toBeGreaterThan(Date.now());
      await reconcileStorage(storage);
      expect((await StorageObjectModel.findById(key))?.attempts).toBe(1);
      await StorageObjectModel.updateOne({ _id: key }, { dueAt: new Date(0), lease: 'lost', attempts: 5 });
      await reconcileStorage(storage);
      expect((await StorageObjectModel.findById(key))?.state).toBe('failed');
    } finally {
      fail.mockRestore();
      warn.mockRestore();
    }
    expect(await storage.stat({ key: live, claim: liveRow.claim })).toBeTruthy();
  });
});
