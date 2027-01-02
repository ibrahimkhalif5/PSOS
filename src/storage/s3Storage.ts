import {
  DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client
} from '@aws-sdk/client-s3';
import { PassThrough, Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  checkedRead, locationId, StorageCollision, storageTimeout, validateFile, validateRef, verifyBytes,
  type FileStorageService, type ObjectRef, type StoredFile
} from './fileStorage.js';

export class S3Storage implements FileStorageService {
  readonly provider = 's3';
  readonly location: string;

  constructor(region: string, private readonly bucket: string,
    private readonly client = new S3Client({
      region, ignoreConfiguredEndpointUrls: true, followRegionRedirects: false,
      requestChecksumCalculation: 'WHEN_REQUIRED'
    })) {
    this.location = locationId(region + '/' + bucket);
  }

  private target(ref: ObjectRef) {
    validateRef(ref);
    return { Bucket: this.bucket, Key: 'parentsos/uploads/' + ref.key };
  }

  async put(ref: StoredFile, body: Readable) {
    validateFile(ref);
    if (ref.version !== undefined) throw new Error('Cannot overwrite a version.');
    const target = this.target(ref);
    const stream = new PassThrough();
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(storageTimeout)]);
    const piping = pipeline(body, verifyBytes(ref), stream, { signal });
    try {
      const [result] = await Promise.all([this.client.send(new PutObjectCommand({
        ...target, Body: stream, ContentLength: ref.size, IfNoneMatch: '*',
        ServerSideEncryption: 'AES256', StorageClass: 'STANDARD',
        ChecksumSHA256: Buffer.from(ref.sha256, 'hex').toString('base64'),
        Metadata: { claim: ref.claim }, ContentType: 'application/octet-stream'
      }), { abortSignal: signal }), piping]);
      return { ...ref, version: result.VersionId };
    } catch (error) {
      if (error instanceof Error && ['PreconditionFailed', 'ConditionalRequestConflict'].includes(error.name)) {
        throw new StorageCollision('Storage object already exists.');
      }
      throw error;
    } finally {
      controller.abort();
      await piping.catch(() => undefined);
    }
  }

  private async inspect(ref: ObjectRef) {
    try {
      const head = await this.client.send(new HeadObjectCommand({
        ...this.target(ref), VersionId: ref.version, ChecksumMode: 'ENABLED'
      }), { abortSignal: AbortSignal.timeout(storageTimeout) });
      if (head.Metadata?.claim !== ref.claim || !head.ETag || !head.ChecksumSHA256 ||
          (ref.version !== undefined && head.VersionId !== ref.version)) {
        throw new Error('Storage ownership or metadata mismatch.');
      }
      const file = {
        key: ref.key, claim: ref.claim, size: head.ContentLength ?? 0,
        sha256: Buffer.from(head.ChecksumSHA256, 'base64').toString('hex'), version: head.VersionId
      };
      validateFile(file);
      return { file, etag: head.ETag };
    } catch (error) {
      if (error instanceof Error && ['NotFound', 'NoSuchKey', 'NoSuchVersion'].includes(error.name)) {
        return null;
      }
      throw error;
    }
  }

  async stat(ref: ObjectRef) {
    return (await this.inspect(ref))?.file ?? null;
  }

  async read(ref: StoredFile) {
    validateFile(ref);
    const result = await this.client.send(new GetObjectCommand({
      ...this.target(ref), VersionId: ref.version
    }), { abortSignal: AbortSignal.timeout(storageTimeout) });
    if (!(result.Body instanceof Readable)) throw new Error('Missing storage stream.');
    if (result.Metadata?.claim !== ref.claim || result.ContentLength !== ref.size ||
        result.VersionId !== ref.version) {
      result.Body.destroy();
      throw new Error('Storage object mismatch.');
    }
    return checkedRead(result.Body, ref);
  }

  async delete(ref: ObjectRef) {
    const object = await this.inspect(ref);
    if (!object) return;
    await this.client.send(new DeleteObjectCommand({
      ...this.target(ref), VersionId: object.file.version, IfMatch: object.etag
    }), { abortSignal: AbortSignal.timeout(storageTimeout) });
  }
}
