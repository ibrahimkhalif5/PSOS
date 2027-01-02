import type { gmail_v1 } from 'googleapis';
import type { GmailProvenance } from '../models/GmailSource.js';
import { decodeMimeEncodedWords } from './gmailConnections.js';
import { fromMailbox } from './gmailDiscovery.js';

// Display only a single, short, printable value from the top-level message.
const unsafe = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\uFFFD]/u;
function displayText(raw: string | null, limit: number) {
  if (!raw) return null;
  const decoded = decodeMimeEncodedWords(raw);
  const value = decoded.trim();
  if (!value || value.length > limit || unsafe.test(decoded) || /[<>]|=\?/.test(value)) return null;
  return value;
}

// Require an explicit numeric offset or UTC equivalent. Date.parse alone can
// normalize impossible dates or interpret an absent zone in the server locale.
function sentTime(raw: string | null) {
  if (!raw) return null;
  const match = /^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), +)?(\d{1,2}) +(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) +([1-9]\d{3}) +([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))? +([+-](?:[01]\d|2[0-3])[0-5]\d|UT|UTC|GMT)(?: +\([A-Za-z]{1,10}\))?$/i.exec(raw);
  if (!match) return null;
  const [, day, month, year, hour, minute, second = '00', zone] = match;
  const monthIndex = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(month.toLowerCase()) / 3;
  const local = new Date(Date.UTC(+year, monthIndex, +day, +hour, +minute, +second));
  if (local.getUTCDate() !== Number(day)) return null;
  const offset = /^[+-]/.test(zone)
    ? (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3))) * (zone[0] === '-' ? -1 : 1) : 0;
  return new Date(local.getTime() - offset * 60000).toISOString();
}

export function gmailDisplay(
  root: gmail_v1.Schema$MessagePart, senderEmail: string, gmail: Pick<GmailProvenance, 'receivedAt' | 'matchedBy'>
) {
  const headers = Array.isArray(root.headers) ? root.headers : [];
  function single(name: string) {
    const matches = headers.filter(h => typeof h?.name === 'string' && h.name.toLowerCase() === name);
    const raw = matches.length === 1 ? matches[0].value : null;
    return typeof raw === 'string' && raw.length <= 2048 && !unsafe.test(raw) ? raw.trim() : null;
  }
  const from = single('from');
  // Never take an address from decoded display text. Use the eligibility-checked mailbox.
  const prefix = from && from.includes('<') && fromMailbox([{ name: 'From', value: from }]) === senderEmail
    ? from.slice(0, from.indexOf('<')).trim().replace(/^"(.*)"$/, '$1') : null;
  const name = displayText(prefix, 200);
  return {
    subject: displayText(single('subject'), 500),
    senderName: name && !name.includes('@') ? name : null,
    senderEmail, sentAt: sentTime(single('date')), receivedAt: gmail.receivedAt, matchedBy: gmail.matchedBy
  };
}
