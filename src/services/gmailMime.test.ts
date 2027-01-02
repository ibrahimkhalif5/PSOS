import { describe, expect, it, vi } from 'vitest';
import type { gmail_v1 } from 'googleapis';
import { decodePart, readMessage, textLimit } from './gmailMime.js';
import { fileLimit } from '../storage/fileStorage.js';

const body = (text: string) => ({ data: Buffer.from(text).toString('base64url'), size: Buffer.byteLength(text) });
const text = (value: string) => ({ mimeType: 'text/plain', body: body(value) });
const html = (value: string) => ({ mimeType: 'text/html', body: body(value) });
const noFetch = async () => null;

describe('bounded Gmail MIME decoding', () => {
  it('prefers plain text in a nested alternative and leaves attachments unread', async () => {
    const load = vi.fn();
    const parsed = readMessage({ mimeType: 'multipart/mixed', parts: [
      { mimeType: 'multipart/alternative', parts: [html('<p>Alternative</p>'), text('Plain notice')] },
      { mimeType: 'text/plain', filename: 'private.txt', body: { attachmentId: 'external', size: 100 } }
    ] }, 'source');
    expect(await parsed.bodyText(load)).toBe('Plain notice');
    expect(load).not.toHaveBeenCalled();
    expect(parsed.attachments[0].info.status).toBe('unsupported');
  });

  it('converts HTML to inert readable text without attributes, scripts, tracking or styles', async () => {
    const parsed = readMessage(html('<html><head><style>private{}</style></head><body><p>Hello &amp; welcome</p>' +
      '<script>alert(1)</script><img src="https://tracker.example"><a href="javascript:x()">Read more</a>' +
      '<div onclick="evil()">Next</div>&lt;img src=x&gt;</body></html>'), 'source');
    const result = await parsed.bodyText(noFetch);
    expect(result).toContain('Hello & welcome');
    expect(result).toContain('Read more');
    expect(result).toContain('Next');
    expect(result).not.toMatch(/<|>|javascript|alert|tracker|private|evil/i);
  });

  it('decodes supported character sets and safely handles unreadable or absent text', async () => {
    const latin = { mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset=iso-8859-1' }],
      body: { data: Buffer.from('caf\u00e9', 'latin1').toString('base64url') } };
    expect(await readMessage(latin, 's').bodyText(noFetch)).toBe('caf\u00e9');
    expect(await readMessage({ mimeType: 'text/plain', body: { attachmentId: 'part' } }, 's')
      .bodyText(async () => body('external text'))).toBe('external text');
    for (const part of [{}, { mimeType: 'text/plain', body: { data: '###' } },
      text('a'.repeat(textLimit + 1)), { ...latin, headers: [{ name: 'Content-Type', value: 'text/plain;charset=bad' }] }]) {
      expect(await readMessage(part, 's').bodyText(noFetch)).toBeNull();
    }
  });

  it('binds a download ID to the source and MIME part independently of the body representation', () => {
    const part = { partId: '1.2', mimeType: 'application/pdf', filename: 'notice.pdf',
      body: { size: 3, attachmentId: 'first' } };
    const id = (source: string, partId: string, body: { size: number; attachmentId?: string; data?: string }) =>
      readMessage({ ...part, partId, body }, source).attachments[0].info.id;
    const original = id('a', '1.2', part.body);
    expect(id('a', '1.2', { size: 3, attachmentId: 'second' })).toBe(original);
    expect(id('a', '1.2', { size: 3, data: 'YWJj' })).toBe(original);
    expect(id('b', '1.2', part.body)).not.toBe(original);
    expect(id('a', '1.3', part.body)).not.toBe(original);
    const sameName = readMessage({ mimeType: 'multipart/mixed', parts: [part, part] }, 'a').attachments;
    expect(sameName[0].info.id).not.toBe(sameName[1].info.id);
  });

  it('bounds MIME resources and rejects invalid base64url and length mismatches', () => {
    let deep: gmail_v1.Schema$MessagePart = text('deep');
    for (let i = 0; i < 9; i++) deep = { mimeType: 'multipart/mixed', parts: [deep] };
    expect(() => readMessage(deep, 's')).toThrow();
    expect(() => readMessage({ mimeType: 'multipart/mixed', parts: Array(101).fill(text('x')) }, 's')).toThrow();
    expect(() => decodePart({ data: 'abc*' }, fileLimit)).toThrow();
    expect(() => decodePart({ data: 'YWJj', size: 1 }, fileLimit)).toThrow();
    expect(() => decodePart({ data: 'YWJj' }, 2)).toThrow();
  });

  it('recognizes unsafe names, unsupported files, calendars, decorative CIDs and independent oversized parts', () => {
    const pdf = { mimeType: 'application/pdf', filename: '../../file.pdf', body: { attachmentId: 'private', size: 80 } };
    const parsed = readMessage({ mimeType: 'multipart/mixed', parts: [
      pdf, { ...pdf, body: { attachmentId: 'big', size: fileLimit + 1 } },
      { mimeType: 'image/png', filename: 'tracking.png', headers: [{ name: 'Content-ID', value: '<cid>' }] },
      { mimeType: 'text/calendar', filename: 'meeting.ics' }, { ...pdf, filename: 'bad.exe' },
      { ...pdf, body: {} }
    ] }, 'source');
    expect(parsed.attachments.map(a => a.info.status)).toEqual(['unverified', 'too_large', 'calendar', 'unsupported', 'unavailable']);
    expect(parsed.attachments[0].info.displayName).toBe('attachment-1.pdf');
    expect(JSON.stringify(parsed.attachments.map(a => a.info))).not.toMatch(/private|tracking|\.\.\//);
  });
});
