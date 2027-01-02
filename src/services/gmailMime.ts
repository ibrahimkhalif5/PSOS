import { createHash } from 'node:crypto';
import type { gmail_v1 } from 'googleapis';
import { parser } from 'sax';
import { fileLimit } from '../storage/fileStorage.js';
import { formats, UploadError } from '../validation/upload.js';

type Part = gmail_v1.Schema$MessagePart;
type Body = gmail_v1.Schema$MessagePartBody;
export const maxDepth = 8;
const maxParts = 100;
export const textLimit = 256 * 1024;

// Ask for one extra level of IDs to detect truncation instead of treating a deep tree as a leaf.
function partFields(depth: number): string {
  return 'partId,mimeType,filename,headers(name,value),body(size,data,attachmentId),parts(' +
    (depth === maxDepth ? 'partId' : partFields(depth + 1)) + ')';
}
export const fullFields = 'id,labelIds,payload(' + partFields(0) + ')';

function header(part: Part, name: string) {
  if (!Array.isArray(part.headers)) return '';
  const value = part.headers.find(h => typeof h?.name === 'string' && h.name.toLowerCase() === name)?.value;
  return typeof value === 'string' ? value : '';
}

function visibleText(value: string) {
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '')
    .replaceAll('<', '\u2039').replaceAll('>', '\u203a').trim();
}

// Text nodes only. No DOM, links, network access, stylesheet evaluation or HTML output.
function htmlText(value: string) {
  const xml = parser(false, { lowercase: true });
  const suppressed = new Set(['script', 'style', 'head', 'template', 'iframe', 'object', 'svg', 'noscript']);
  const breaks = new Set(['p', 'div', 'br', 'li', 'tr', 'td', 'hr', 'h1', 'h2', 'h3', 'blockquote']);
  const output: string[] = [];
  let hidden = 0;
  let nodes = 0;
  xml.onopentag = tag => {
    if (++nodes > 4096) throw new Error('HTML limit');
    if (suppressed.has(tag.name)) hidden++;
    if (!hidden && breaks.has(tag.name)) output.push('\n');
  };
  xml.onclosetag = name => {
    if (suppressed.has(name)) hidden = Math.max(0, hidden - 1);
    if (!hidden && breaks.has(name)) output.push('\n');
  };
  xml.ontext = text => { if (!hidden) output.push(text.replace(/\s+/g, ' ')); };
  xml.write('<div>' + value + '</div>').close();
  return visibleText(output.join('').replace(/ *\n[ \n]*/g, '\n'));
}

function decodedSize(data: string) {
  return Math.floor((data.length - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)) * 3 / 4);
}

export function decodePart(body: Body, max: number): Buffer {
  const data = body.data;
  if (typeof data !== 'string' || !data.length) throw new UploadError('FILE_UNREADABLE');
  if (decodedSize(data) > max || (body.size ?? 0) > max) throw new UploadError('PAYLOAD_TOO_LARGE');
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(data) || (data.includes('=') && data.length % 4 !== 0)) {
    throw new UploadError('FILE_UNREADABLE');
  }
  const bytes = Buffer.from(data, 'base64url');
  if (!bytes.length || (body.size != null && body.size !== bytes.length) ||
      bytes.toString('base64url') !== data.replace(/=+$/, '')) throw new UploadError('FILE_UNREADABLE');
  return bytes;
}

function textFrom(part: Part, body: Body) {
  const charset = /(?:^|;)\s*charset\s*=\s*["']?([^;"'\s]+)/i.exec(header(part, 'content-type'))?.[1] ?? 'utf-8';
  const decoded = new TextDecoder(charset, { fatal: true }).decode(decodePart(body, textLimit));
  return part.mimeType?.toLowerCase() === 'text/html' ? htmlText(decoded) : visibleText(decoded);
}

export function readMessage(root: Part, sourceId: string) {
  const texts: Part[] = [];
  const attachments: Array<{
    body: Body;
    info: { id: string; displayName: string; contentType: string; sizeBytes: number | null;
      status: 'unverified' | 'unsupported' | 'too_large' | 'unavailable' | 'calendar' };
  }> = [];
  let count = 0;
  function visit(part: Part, depth: number, path: string) {
    if (++count > maxParts || depth > maxDepth || (part.parts?.length ?? 0) > maxParts - count ||
        (part.headers?.length ?? 0) > 200) throw new UploadError('PAYLOAD_TOO_LARGE');
    const mime = part.mimeType?.toLowerCase() ?? '';
    const disposition = header(part, 'content-disposition').trim().toLowerCase();
    const attached = disposition.startsWith('attachment') || /;\s*filename\*?=/i.test(disposition) ||
      /;\s*name\*?=/i.test(header(part, 'content-type'));
    const name = part.filename?.trim() ?? '';
    if (mime.startsWith('multipart/') && !attached && !name) {
      part.parts?.forEach((child, i) => visit(child, depth + 1, path + '.' + i));
      return;
    }
    if (!attached && !name && (mime === 'text/plain' || mime === 'text/html')) {
      texts.push(part);
      return;
    }
    if (!disposition.startsWith('attachment') && mime.startsWith('image/') &&
        (!name || disposition.startsWith('inline') || header(part, 'content-id'))) return;
    if (!mime && !name && !attached) return;

    const body = part.body ?? {};
    const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
    const known = Object.entries(formats).find(([key, type]) => type === mime && (!name || key === ext));
    const calendar = mime === 'text/calendar' || ext === 'ics';
    const size = body.size ?? (typeof body.data === 'string' ? decodedSize(body.data) : null);
    const sizeBytes = size !== null && Number.isSafeInteger(size) && size >= 0 ? size : null;
    const validId = typeof body.attachmentId === 'string' && /^[A-Za-z0-9_-]{1,2048}$/.test(body.attachmentId);
    const inline = typeof body.data === 'string' && !!body.data;
    const status = calendar ? 'calendar' : !known ? 'unsupported' :
      (sizeBytes ?? 0) > fileLimit || (inline && decodedSize(body.data!) > fileLimit) ? 'too_large' :
      sizeBytes === 0 || validId === inline || (body.attachmentId != null && !validId) || (body.size != null && sizeBytes === null) ? 'unavailable' : 'unverified';
    // Gmail's external fetch ID can change between FULL reads. Match the same MIME
    // part across requests and use only the freshly returned body for retrieval.
    const id = 'g_' + createHash('sha256').update(JSON.stringify([
      sourceId, path, part.partId
    ])).digest('hex').slice(0, 32);
    const fallback = 'attachment-' + (attachments.length + 1) + (known ? '.' + known[0] : '');
    const displayName = !name || name.length > 180 || /[\\/:*?"<>|\p{C}]/u.test(name) ||
      /^(\.|(?:con|aux|prn|nul|com\d|lpt\d)\.)|[. ]$/i.test(name) ? fallback : name;
    attachments.push({ body, info: {
      id, displayName, contentType: known?.[1] ?? 'application/octet-stream', sizeBytes, status
    } });
  }
  visit(root, 0, '0');

  async function bodyText(load: (id: string) => Promise<Body | null>) {
    // Prefer plain text across alternatives. Never fetch named attachments as message text.
    let remaining = textLimit;
    let externalReads = 0;
    for (const type of ['text/plain', 'text/html']) {
      for (const part of texts) {
        if (part.mimeType?.toLowerCase() !== type || !part.body || (part.body.size ?? 0) > remaining) continue;
        const id = part.body.attachmentId;
        if (id && (!/^[A-Za-z0-9_-]{1,2048}$/.test(id) || ++externalReads > 2)) continue;
        const body = id ? await load(id) : part.body;
        if (!body?.data) continue;
        const size = decodedSize(body.data);
        if (size > remaining) continue;
        remaining -= size;
        try {
          const text = textFrom(part, body);
          if (text) return text;
        } catch { /* Unsupported charset or malformed alternative. Try the next safe part. */ }
      }
    }
    return null;
  }
  return { attachments, bodyText };
}
