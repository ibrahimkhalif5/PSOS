import { createHash } from 'node:crypto';

function digest(...fields: string[]) {
  return createHash('sha256').update(JSON.stringify(fields)).digest('hex');
}

export function gmailMailboxKey(owner: string, email: string) {
  return digest('gmail-mailbox-v1', owner, email.trim().toLowerCase());
}

export function gmailDedupeKey(owner: string, mailboxKey: string, messageId: string) {
  return 'gmail:v1:' + digest(owner, mailboxKey, messageId);
}
