import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { link, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand,
  type S3Client } from '@aws-sdk/client-s3';
import { allocateFile, fileLimit, StorageCollision } from './fileStorage.js';
import { LocalStorage } from './localStorage.js';
import { S3Storage } from './s3Storage.js';

const data = Buffer.from('synthetic fixture');
const digest = createHash('sha256').update(data).digest();
const file = () => allocateFile({ size: data.length, sha256: digest.toString('hex') });
const body = () => Readable.from([data.subarray(0, 3), data.subarray(3)]);
const interrupted = () => Readable.from((async function* () {
  yield data.subarray(0, 2);
  throw new Error('Interrupted');
})());

describe('private local storage', () => {
  let root: string;
  let directory: string;
  let local: LocalStorage;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'parentsos-storage-'));
    directory = join(root, 'private');
    local = await LocalStorage.create(directory);
  });
  afterEach(async () => { await rm(root, { recursive: true, force: true }); });

  it('round trips a bounded stream, rejects overwrites and deletes idempotently', async () => {
    const ref = await local.put(file(), body());
    expect(await local.stat(ref)).toEqual(ref);
    await expect(local.put(ref, body())).rejects.toThrow(StorageCollision);
    expect(await buffer(await local.read(ref))).toEqual(data);
    await local.delete(ref);
    await local.delete(ref);
    expect(await local.stat(ref)).toBeNull();
  });
  it('rejects unsafe roots, aliases, traversal and hard links without touching other data', async () => {
    await expect(LocalStorage.create(process.cwd())).rejects.toThrow();
    await expect(LocalStorage.create(join(root, 'public'))).rejects.toThrow();
    const alias = join(root, 'alias');
    await symlink(directory, alias, 'junction');
    await expect(LocalStorage.create(alias)).rejects.toThrow();
    const ref = file();
    await expect(local.delete({ ...ref, key: '../outside' })).rejects.toThrow();
    await expect(local.read({ ...ref, claim: 'a\\b' })).rejects.toThrow();
    const outside = join(root, 'outside');
    await writeFile(outside, data);
    await link(outside, join(directory, ref.key + '-' + ref.claim));
    await expect(local.read(ref)).rejects.toThrow();
    await expect(local.delete(ref)).rejects.toThrow();
    expect(await readFile(outside)).toEqual(data);
  });
  it('bounds input and removes partial writes on disconnect, truncation or checksum mismatch', async () => {
    expect(() => allocateFile({ ...file(), size: fileLimit + 1 })).toThrow();
    for (const stream of [interrupted(), Readable.from('x'), Readable.from([data, data]),
      Readable.from(Buffer.alloc(data.length))]) {
      await expect(local.put(file(), stream)).rejects.toThrow();
      expect(await readdir(directory)).toEqual([]);
    }
  });
});

describe('S3 with injected transport only', () => {
  const send = vi.fn();
  const storage = new S3Storage('ca-central-1', 'synthetic-test-only', { send } as unknown as S3Client);
  const ref = { ...file(), version: 'test-version' };
  const head = {
    VersionId: ref.version, ContentLength: data.length, Metadata: { claim: ref.claim },
    ChecksumSHA256: digest.toString('base64'), ETag: '"synthetic"'
  };
  beforeEach(() => { send.mockReset(); });

  it('uses encrypted conditional writes, verifies metadata and pins reads/deletes to a version', async () => {
    send.mockImplementationOnce(async (command: PutObjectCommand) => {
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toMatchObject({
        Bucket: 'synthetic-test-only', Key: 'parentsos/uploads/' + ref.key,
        IfNoneMatch: '*', StorageClass: 'STANDARD', ServerSideEncryption: 'AES256',
        ContentLength: data.length, ChecksumSHA256: head.ChecksumSHA256
      });
      expect(await buffer(command.input.Body as Readable)).toEqual(data);
      return { VersionId: ref.version };
    }).mockResolvedValueOnce(head).mockResolvedValueOnce({ ...head, Body: body() })
      .mockResolvedValueOnce(head).mockResolvedValueOnce({})
      .mockRejectedValueOnce(Object.assign(new Error(), { name: 'NotFound' }));
    expect(await storage.put({ ...ref, version: undefined }, body())).toEqual(ref);
    expect(await storage.stat(ref)).toEqual(ref);
    expect(await buffer(await storage.read(ref))).toEqual(data);
    await storage.delete(ref);
    await storage.delete(ref);
    const commands = send.mock.calls.map(([command]) => command);
    expect(commands[1]).toBeInstanceOf(HeadObjectCommand);
    expect(commands[2]).toBeInstanceOf(GetObjectCommand);
    expect(commands[2].input.VersionId).toBe(ref.version);
    expect(commands[4]).toBeInstanceOf(DeleteObjectCommand);
    expect(commands[4].input).toMatchObject({ VersionId: ref.version, IfMatch: head.ETag });
    expect(commands).toHaveLength(6);
  });
  it('refuses mismatched claims, missing access and invalid references', async () => {
    send.mockResolvedValueOnce({ ...head, Metadata: { claim: 'different' } })
      .mockRejectedValueOnce(new Error('AccessDenied'));
    await expect(storage.delete(ref)).rejects.toThrow();
    await expect(storage.delete(ref)).rejects.toThrow('AccessDenied');
    await expect(storage.delete({ ...ref, key: '../foreign' })).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(2);
  });
  it('aborts on stream failure and propagates write failures', async () => {
    send.mockImplementationOnce(async command => { await buffer(command.input.Body); })
      .mockRejectedValueOnce(Object.assign(new Error(), { name: 'PreconditionFailed' }));
    await expect(storage.put(file(), interrupted())).rejects.toThrow();
    await expect(storage.put(file(), body())).rejects.toThrow(StorageCollision);
  });
});
