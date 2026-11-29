import { randomBytes, timingSafeEqual } from 'node:crypto';

export function createOAuthState(): string {
  return randomBytes(32).toString('base64url');
}

export function matchesOAuthState(actual: unknown, expected: string): boolean {
  if (
    typeof actual !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(actual) ||
    !/^[A-Za-z0-9_-]{43}$/.test(expected)
  ) {
    return false;
  }
  return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}
