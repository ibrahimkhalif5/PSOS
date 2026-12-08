import { describe, expect, it } from 'vitest';
import { FixedWindowRateLimiter } from './passwordResetRateLimit.js';

describe('FixedWindowRateLimiter', () => {
  it('rejects requests over the limit until the fixed window expires', () => {
    let now = 1_000;
    const limiter = new FixedWindowRateLimiter(2, 1_000, 10, () => now);

    expect(limiter.consume('127.0.0.1')).toBe(true);
    expect(limiter.consume('127.0.0.1')).toBe(true);
    expect(limiter.consume('127.0.0.1')).toBe(false);
    expect(limiter.consume('127.0.0.2')).toBe(true);

    now += 1_000;
    expect(limiter.consume('127.0.0.1')).toBe(true);
  });
});
