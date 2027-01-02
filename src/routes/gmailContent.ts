import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { approveContent, ContentFailure, readGmailContent } from '../services/gmailContent.js';
import { DiscoveryFailure } from '../services/gmailDiscovery.js';
import { UploadError } from '../validation/upload.js';

const active = new Set<string>();
const providerErrors = {
  configuration: [503, 'GMAIL_INTEGRATION_NOT_CONFIGURED', 'Gmail integration requires configuration.'],
  changed: [409, 'GMAIL_ACCESS_CHANGED', 'The message is no longer authorized.'],
  reconnect_required: [409, 'GMAIL_RECONNECT_REQUIRED', 'Reconnect this Gmail account.'],
  timeout: [504, 'GMAIL_CONTENT_TIMEOUT', 'The request timed out.'],
  rate_limited: [429, 'GMAIL_RATE_LIMITED', 'Try again later.']
} as const;

function failure(res: Response, error: unknown) {
  if (res.destroyed || res.headersSent) return;
  if (error instanceof ContentFailure || error instanceof UploadError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message } });
  }
  if (error instanceof DiscoveryFailure) {
    const [status, code, message] = providerErrors[error.reason as keyof typeof providerErrors] ??
      [502, 'GMAIL_CONTENT_UNAVAILABLE', 'Gmail is temporarily unavailable.'];
    return res.status(status).json({ error: { code, message } });
  }
  // Neither provider nor parser exceptions are safe to serialize or log.
  return res.status(500).json({ error: { code: 'GMAIL_CONTENT_FAILED', message: 'The request failed.' } });
}

export async function contentApproval(req: Request, res: Response) {
  if (!req.get('origin')) {
    return res.status(403).json({ error: { code: 'ORIGIN_NOT_ALLOWED', message: 'Request origin is required.' } });
  }
  if (Object.keys(req.query).length || !req.body || typeof req.body.contentApproved !== 'boolean' ||
      Object.keys(req.body).length !== 1) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Provide a contentApproved boolean.' } });
  }
  try {
    const approval = await approveContent(res.locals.sourceAccess, String(req.params.id), req.body.contentApproved);
    return res.json({ data: { approval } });
  } catch (error) {
    return failure(res, error);
  }
}

export async function gmailContent(req: Request, res: Response) {
  const owner = res.locals.sourceAccess;
  if (req.method !== 'GET') return res.sendStatus(405);
  if (Object.keys(req.query).length) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'No query parameters are accepted.' } });
  }
  if (active.size >= 2 || active.has(owner.userId)) return failure(res, new ContentFailure('GMAIL_CONTENT_LIMIT'));
  const controller = new AbortController();
  res.once('close', () => controller.abort());
  active.add(owner.userId);
  try {
    const attachmentId = req.params.attachmentId;
    const result = await readGmailContent(owner, String(req.params.id), controller.signal,
      attachmentId ? { attachmentId: String(attachmentId), scanner: req.app.locals.gmailScanner } : undefined);
    if (res.destroyed) return;
    res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
    if (result.content) return res.json({ data: { content: result.content } });
    const file = result.file;
    res.attachment(file.displayName).set({
      'Content-Type': file.contentType, 'Content-Length': String(file.bytes.length)
    });
    await pipeline(Readable.from([file.bytes]), res, { signal: controller.signal });
  } catch (error) {
    return failure(res, error);
  } finally {
    active.delete(owner.userId);
  }
}
