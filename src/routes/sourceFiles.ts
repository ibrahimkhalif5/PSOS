import type { Request, Response } from 'express';
import { pipeline } from 'node:stream/promises';
import type { SourceFiles } from '../services/sourceFiles.js';
import { parseUpload } from '../validation/multipart.js';
import { UploadError } from '../validation/upload.js';

function failure(res: Response, reason: unknown) {
  if (res.destroyed || res.headersSent) return;
  const error = reason instanceof UploadError ? reason : new UploadError('STORAGE_UNAVAILABLE');
  if (error.status === 429) res.set('Retry-After', '60');
  res.status(error.status).json({ error: { code: error.code, message: error.message, details: error.details } });
}

function cancellation(res: Response) {
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  return controller.signal;
}

export async function uploadSource(req: Request, res: Response) {
  if (!req.get('origin')) {
    return res.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Request origin is not allowed.' } });
  }
  const service: SourceFiles | undefined = req.app.locals.sourceFiles;
  const owner = res.locals.sourceAccess;
  let release;
  try {
    if (!service) throw new UploadError('STORAGE_UNAVAILABLE');
    release = service.acquire(owner.userId, 'uploads');
    const signal = cancellation(res);
    const { files, context } = await parseUpload(req);
    const result = await service.submit(owner, context, files, signal);
    if (result.status === 'household-missing') {
      return res.status(404).json({ error: { code: 'HOUSEHOLD_NOT_FOUND', message: 'Household unavailable.' } });
    }
    if (result.status === 'duplicate') {
      return res.status(409).json({ error: { code: 'SOURCE_DUPLICATE', message: 'This source already exists.' } });
    }
    return res.status(201).json({ data: { source: result.source } });
  } catch (error) {
    if (!req.complete && !res.destroyed) res.set('Connection', 'close');
    failure(res, error);
  } finally {
    release?.();
  }
}

export async function downloadAttachment(req: Request, res: Response) {
  const service: SourceFiles | undefined = req.app.locals.sourceFiles;
  const owner = res.locals.sourceAccess;
  let release;
  try {
    if (!service) throw new UploadError('STORAGE_UNAVAILABLE');
    release = service.acquire(owner.userId, 'downloads');
    const signal = cancellation(res);
    const file = await service.download(owner, String(req.params.id), String(req.params.attachmentId), signal);
    if (!file) {
      return res.status(404).json({ error: { code: 'ATTACHMENT_NOT_FOUND', message: 'Attachment unavailable.' } });
    }
    res.attachment(file.displayName).set({
      'Content-Type': file.contentType, 'Content-Length': String(file.size),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store'
    });
    await pipeline(file.stream, res, { signal });
  } catch (error) {
    failure(res, error);
  } finally {
    release?.();
  }
}
