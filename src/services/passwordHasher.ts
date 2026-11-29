import { pbkdf2, randomBytes, timingSafeEqual } from 'node:crypto';

const saltLength = 16;
const keyLength = 32;
const iterations = 600_000;

function deriveKey(password: string, salt: Buffer, iterationCount: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    pbkdf2(password, salt, iterationCount, keyLength, 'sha256', (error, key) => {
      if (error) {
        reject(error);
      } else {
        resolve(key);
      }
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const derivedKey = await deriveKey(password, salt, iterations);

  return [
    'pbkdf2-sha256',
    iterations,
    salt.toString('base64url'),
    derivedKey.toString('base64url')
  ].join('$');
}

export async function verifyPassword(
  password: string,
  passwordHash: string
): Promise<boolean> {
  const parts = passwordHash.split('$');
  if (parts.length !== 4) return false;

  const [algorithm, storedIterations, encodedSalt, encodedDigest] = parts;
  if (
    algorithm !== 'pbkdf2-sha256' ||
    storedIterations !== String(iterations) ||
    !encodedSalt ||
    !encodedDigest
  ) {
    return false;
  }

  const salt = Buffer.from(encodedSalt, 'base64url');
  const expectedDigest = Buffer.from(encodedDigest, 'base64url');
  if (
    salt.length !== saltLength ||
    expectedDigest.length !== keyLength ||
    salt.toString('base64url') !== encodedSalt ||
    expectedDigest.toString('base64url') !== encodedDigest
  ) {
    return false;
  }

  const derivedKey = await deriveKey(password, salt, iterations);
  return timingSafeEqual(derivedKey, expectedDigest);
}
