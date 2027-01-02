import type { IncomingHttpHeaders } from 'node:http';
import type { Readable } from 'node:stream';
import type { gmail_v1 } from 'googleapis';
import { DiscoveryFailure, metadataParameters, providerRead } from './gmailDiscovery.js';
import { fullFields } from './gmailMime.js';
import { UploadError } from '../validation/upload.js';

const envelopeLimit = 12 * 1024 * 1024;
const metadataLimit = 64 * 1024;
type Response = { status: number; data: Readable; headers?: Headers | IncomingHttpHeaders };

// Gaxios normally buffers non-2xx streams. Handle those statuses inside the same byte cap.
class ResponseLimit extends DiscoveryFailure {
  constructor() { super('provider_unavailable'); }
}

async function boundedJson(response: Response, max: number, signal: AbortSignal) {
  const { data, status } = response;
  const success = status === 200;
  const limit = success ? max : metadataLimit;
  const abort = () => { data.destroy(); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const length = response.headers instanceof Headers ? response.headers.get('content-length') : response.headers?.['content-length'];
    if (Number(length) > limit) throw new ResponseLimit();
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of data) {
      signal.throwIfAborted();
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.length;
      if (total > limit || chunks.length >= 8192) throw new ResponseLimit();
      chunks.push(bytes);
    }
    signal.throwIfAborted();
    const raw = Buffer.concat(chunks, total).toString('utf8');
    // Cap structural complexity before JSON.parse materializes the object tree.
    let tokens = 0;
    for (let i = 0; i < raw.length; i++) {
      if ('[{,'.includes(raw[i]) && ++tokens > 50000) throw new ResponseLimit();
    }
    let json;
    try { json = JSON.parse(raw); } catch { json = null; }
    if (!success) throw { response: { status, data: json, headers: response.headers } };
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new DiscoveryFailure('provider_unavailable');
    return json;
  } finally {
    signal.removeEventListener('abort', abort);
    data.destroy();
  }
}

export function contentProvider(
  messages: gmail_v1.Resource$Users$Messages, messageId: string, signal: AbortSignal,
  check: () => Promise<void>
) {
  const options = {
    responseType: 'stream' as const, retry: false, signal, redirect: 'error' as const,
    validateStatus: () => true
  };
  let remaining = 26 * 1024 * 1024;
  async function read<T>(request: () => Promise<Response>, cap: number): Promise<T | null> {
    try {
      return await providerRead<T>(signal, async () => {
        await check();
        signal.throwIfAborted();
        if (remaining < cap) throw new ResponseLimit();
        remaining -= cap;
        return boundedJson(await request(), cap, signal);
      }, 'metadata');
    } catch (error) {
      if (error instanceof ResponseLimit) throw new UploadError('PAYLOAD_TOO_LARGE');
      throw error;
    }
  }
  return {
    metadata: () => read<gmail_v1.Schema$Message>(() =>
      messages.get(metadataParameters(messageId), options), metadataLimit),
    full: () => read<gmail_v1.Schema$Message>(() => messages.get({
      userId: 'me', id: messageId, format: 'full', fields: fullFields
    }, options), envelopeLimit),
    part: (id: string, cap = envelopeLimit) => read<gmail_v1.Schema$MessagePartBody>(() =>
      messages.attachments.get({ userId: 'me', messageId, id, fields: 'size,data' }, options), cap)
  };
}
