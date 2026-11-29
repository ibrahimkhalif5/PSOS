import {
  createCipheriv,
  createDecipheriv,
  randomBytes
} from 'node:crypto';
import { getGoogleOAuthTokenEncryptionKey } from '../config/env.js';

const algorithm = 'aes-256-gcm';

export function encryptGoogleOAuthToken(
  token: string,
  key = getGoogleOAuthTokenEncryptionKey()
): string {
  if (key.length !== 32) {
    throw new Error('Google OAuth token encryption requires a 32-byte key.');
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv(algorithm, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(token, 'utf8'),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return [
    'v1',
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url')
  ].join('.');
}

export function decryptGoogleOAuthToken(
  value: string,
  key = getGoogleOAuthTokenEncryptionKey()
): string {
  if (key.length !== 32) {
    throw new Error('Google OAuth token encryption requires a 32-byte key.');
  }

  const [version, encodedIv, encodedTag, encodedCiphertext, extra] =
    value.split('.');
  if (
    version !== 'v1' ||
    !encodedIv ||
    !encodedTag ||
    encodedCiphertext === undefined ||
    extra !== undefined
  ) {
    throw new Error('Stored Gmail credential is invalid.');
  }

  try {
    const iv = Buffer.from(encodedIv, 'base64url');
    const tag = Buffer.from(encodedTag, 'base64url');
    const ciphertext = Buffer.from(encodedCiphertext, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) {
      throw new Error('Stored Gmail credential is invalid.');
    }
    const decipher = createDecipheriv(algorithm, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(ciphertext),
      decipher.final()
    ]).toString('utf8');
  } catch {
    throw new Error('Stored Gmail credential could not be decrypted.');
  }
}

export const encryptGmailToken = encryptGoogleOAuthToken;
export const decryptGmailToken = decryptGoogleOAuthToken;
