import { describe, expect, it } from 'vitest';
import { gmailDisplay } from './gmailDisplay.js';

const email = 'sender@example.test';
function display(...values: [string, string][]) {
  return gmailDisplay({ headers: values.map(([name, value]) => ({ name, value })) },
    email, { receivedAt: new Date(1000), matchedBy: 'both' });
}

describe('approved Gmail display metadata', () => {
  it('ignores ambiguous headers, spoofed names and invalid timestamps', () => {
    expect(display(['Subject', 'A'], ['subject', 'B'], ['From', 'Other <other@example.test>'],
      ['Date', '31 Feb 2026 10:00 +0000'])).toMatchObject({
      subject: null, senderName: null, senderEmail: email, sentAt: null, matchedBy: 'both'
    });
    expect(display(['From', email], ['From', 'A <sender@example.test>']).senderName).toBeNull();
    expect(display(['Date', '2026-01-01']).sentAt).toBeNull();
    expect(display(['Date', '1 Jan 2026 00:10 +0530']).sentAt).toBe('2025-12-31T18:40:00.000Z');
  });

  it('rejects markup, controls, encoded injection and excessive header lengths', () => {
    for (const value of ['one\r\nBcc: two', '=?utf-8?q?one=0D=0Atwo?=', '<img src=x>', 'a\u202eb',
      '=?utf-8?q?=3Cscript=3E?=', 'x'.repeat(2049)]) {
      const result = display(['Subject', value], ['From', value + ' <' + email + '>']);
      expect(result.subject).toBeNull();
      expect(result.senderName).toBeNull();
    }
  });
});
