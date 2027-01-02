import { createHash, randomUUID } from 'node:crypto';
import { addAbortSignal, Readable, Transform } from 'node:stream';

export const fileLimit = 8 * 1024 * 1024;
export const requestLimit = 16 * 1024 * 1024;
export const maxFiles = 3;
export const storageTimeout = 120_000;
export const identifierPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const checksumPattern = /^[a-f0-9]{64}$/;

export interface ObjectRef {
  readonly key: string;
  readonly claim: string;
  readonly version?: string;
}

export interface FileMetadata {
  size: number;
  sha256: string;
}

export type StoredFile = ObjectRef & FileMetadata;

// Internal only. The service layer resolves ownership before using a reference.
export interface FileStorageService {
  readonly provider: 'local' | 's3';
  readonly location: string;
  put(ref: StoredFile, body: Readable): Promise<StoredFile>;
  stat(ref: ObjectRef): Promise<StoredFile | null>;
  read(ref: StoredFile): Promise<Readable>;
  delete(ref: ObjectRef): Promise<void>;
}

// Failed conditional creates never grant permission to delete the existing object.
export class StorageCollision extends Error {}

export function allocateFile(metadata: FileMetadata): StoredFile {
  const ref = { key: randomUUID(), claim: randomUUID(), size: metadata.size, sha256: metadata.sha256 };
  validateFile(ref);
  return ref;
}

export function validateRef(ref: ObjectRef) {
  if (!identifierPattern.test(ref.key) || !identifierPattern.test(ref.claim) ||
      (ref.version !== undefined && !/^[\x21-\x7e]{1,1024}$/.test(ref.version))) {
    throw new Error('Invalid storage reference.');
  }
}

export function validateFile(ref: StoredFile) {
  validateRef(ref);
  if (!Number.isSafeInteger(ref.size) || ref.size < 1 || ref.size > fileLimit ||
      !checksumPattern.test(ref.sha256)) throw new Error('Invalid file metadata.');
}

export function locationId(location: string) {
  return createHash('sha256').update(location).digest('hex');
}

// Require the measured length and checksum of the private, validated input.
export function verifyBytes(ref: FileMetadata) {
  const hash = createHash('sha256');
  let size = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, done) {
      size += chunk.length;
      if (size > ref.size) return done(new Error('File exceeds declared size.'));
      hash.update(chunk);
      done(null, chunk);
    },
    flush(done) {
      if (size !== ref.size || hash.digest('hex') !== ref.sha256) {
        return done(new Error('File integrity check failed.'));
      }
      done();
    }
  });
}

export function checkedRead(stream: Readable, ref: StoredFile) {
  const checked = Readable.from(stream.compose(verifyBytes(ref)), { objectMode: false });
  return addAbortSignal(AbortSignal.timeout(storageTimeout), checked);
}
