import { describe, expect, it } from 'vitest';
import { decryptGmailToken, encryptGmailToken } from './gmailTokenEncryption.js';

const key = Buffer.alloc(32, 7);

describe('Gmail token encryption', () => {
  it('encrypts tokens with authenticated encryption and decrypts them', () => {
    const encrypted = encryptGmailToken('refresh-secret', key);

    expect(encrypted).not.toContain('refresh-secret');
    expect(decryptGmailToken(encrypted, key)).toBe('refresh-secret');
    expect(encryptGmailToken('refresh-secret', key)).not.toBe(encrypted);
  });

  it('rejects modified ciphertext and a key with the wrong length', () => {
    const encrypted = encryptGmailToken('access-secret', key);
    const parts = encrypted.split('.');
    const ciphertext = parts[3]!;
    parts[3] = `${ciphertext[0] === 'A' ? 'B' : 'A'}${ciphertext.slice(1)}`;
    const changed = parts.join('.');

    expect(() => decryptGmailToken(changed, key)).toThrow(
      'Stored Gmail credential could not be decrypted.'
    );
    expect(() => encryptGmailToken('access-secret', Buffer.alloc(16))).toThrow(
      'Google OAuth token encryption requires a 32-byte key.'
    );
  });
});
