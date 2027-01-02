import { Busboy } from '@fastify/busboy';
import type { Request } from 'express';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileLimit, maxFiles, requestLimit } from '../storage/fileStorage.js';
import { uploadContext, UploadError, type UploadFile } from './upload.js';

const fields = new Set(['kind', 'title', 'text', 'submissionApproved']);

// A bounded private RAM spool supports files-first clients. No disk/object writes before consent.
export async function parseUpload(req: Request) {
  if (!req.is('multipart/form-data') || req.get('content-encoding') ||
      (req.get('content-type')?.length ?? 0) > 256) throw new UploadError('VALIDATION_ERROR');
  const input: Record<string, string> = Object.create(null);
  const files: UploadFile[] = [];
  let received = 0;
  let error: UploadError | undefined;
  const meter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      if (received > requestLimit) done(new UploadError('PAYLOAD_TOO_LARGE'));
      else done(null, chunk);
    }
  });
  const fail = (reason: UploadError) => { error ??= reason; };
  const oversized = () => fail(new UploadError('PAYLOAD_TOO_LARGE'));
  const aborted = () => meter.destroy(new UploadError('VALIDATION_ERROR'));
  const timer = setTimeout(() => meter.destroy(new UploadError('UPLOAD_TIMEOUT')), 60_000);
  try {
    const parser = new Busboy({
      headers: { 'content-type': req.get('content-type')! }, preservePath: true,
      limits: { files: maxFiles, fields: fields.size, parts: maxFiles + fields.size,
        fileSize: fileLimit, fieldSize: 200_001, headerPairs: 16, headerSize: 8192 }
    });
    parser.on('filesLimit', oversized).on('partsLimit', oversized)
      .on('fieldsLimit', () => fail(new UploadError('VALIDATION_ERROR')));
    parser.on('field', (name, value, nameTruncated, truncated) => {
      if (!fields.has(name) || Object.hasOwn(input, name) || nameTruncated || truncated) {
        return fail(new UploadError('VALIDATION_ERROR'));
      }
      input[name] = value;
    });
    parser.on('file', (name, stream, displayName, encoding, contentType) => {
      if (name !== 'files' || !displayName || !['7bit', 'binary', '8bit'].includes(encoding)) {
        fail(new UploadError('VALIDATION_ERROR'));
      }
      // A fixed ceiling also bounds allocation overhead for highly fragmented requests.
      const spool = Buffer.alloc(fileLimit);
      let length = 0;
      stream.on('limit', oversized);
      stream.on('error', () => fail(new UploadError('VALIDATION_ERROR')));
      stream.on('data', (chunk: Buffer) => {
        if (error) return;
        if (length + chunk.length > fileLimit) return oversized();
        length += chunk.copy(spool, length);
      });
      stream.on('end', () => {
        if (!error) files.push({ bytes: spool.subarray(0, length), displayName, contentType });
      });
    });
    req.once('aborted', aborted);
    req.once('error', aborted);
    const done = pipeline(meter, parser);
    req.pipe(meter);
    await done;
  } catch (reason) {
    if (reason instanceof UploadError) throw reason;
    throw new UploadError('VALIDATION_ERROR');
  } finally {
    clearTimeout(timer);
    req.off('aborted', aborted);
    req.off('error', aborted);
    req.unpipe(meter);
  }
  if (error) throw error;
  if (!files.length || !req.complete) throw new UploadError('VALIDATION_ERROR');
  return { files, context: uploadContext(input) };
}
