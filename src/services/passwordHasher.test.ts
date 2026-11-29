import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './passwordHasher.js';

describe('hashPassword', () => {
  it('returns a parameterized PBKDF2 hash instead of the password', async () => {
    const password = 'P@ssw0rd-Example';
    const hash = await hashPassword(password);
    const [algorithm, iterations, salt, digest] = hash.split('$');

    expect(algorithm).toBe('pbkdf2-sha256');
    expect(iterations).toBe('600000');
    expect(Buffer.from(salt ?? '', 'base64url')).toHaveLength(16);
    expect(Buffer.from(digest ?? '', 'base64url')).toHaveLength(32);
    expect(hash).not.toBe(password);
  });

  it('verifies matching passwords and rejects mismatches or malformed hashes', async () => {
    const password = 'P@ssw0rd-Example';
    const hash = await hashPassword(password);

    await expect(verifyPassword(password, hash)).resolves.toBe(true);
    await expect(verifyPassword('incorrect-password', hash)).resolves.toBe(false);
    await expect(verifyPassword(password, 'malformed-hash')).resolves.toBe(false);
  });
});
