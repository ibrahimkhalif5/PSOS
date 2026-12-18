interface RateLimitWindow {
  startedAt: number;
  requestCount: number;
}

export class FixedWindowRateLimiter {
  private readonly windows = new Map<string, RateLimitWindow>();

  constructor(
    private readonly maximumRequests: number,
    private readonly windowMs: number,
    private readonly maximumKeys = 10_000,
    private readonly now: () => number = Date.now
  ) {
    if (
      !Number.isSafeInteger(maximumRequests) ||
      maximumRequests < 1 ||
      !Number.isSafeInteger(windowMs) ||
      windowMs < 1 ||
      !Number.isSafeInteger(maximumKeys) ||
      maximumKeys < 1
    ) {
      throw new RangeError('Rate limiter configuration is invalid.');
    }
  }

  consume(key: string): boolean {
    const now = this.now();
    if (!Number.isFinite(now)) throw new RangeError('Rate limiter clock is invalid.');

    const current = this.windows.get(key);
    if (current && now - current.startedAt < this.windowMs) {
      if (current.requestCount >= this.maximumRequests) return false;
      current.requestCount += 1;
      return true;
    }

    if (!current && this.windows.size >= this.maximumKeys) {
      const oldestKey = this.windows.keys().next().value;
      if (oldestKey !== undefined) this.windows.delete(oldestKey);
    }
    this.windows.set(key, { startedAt: now, requestCount: 1 });
    return true;
  }

  clear(): void {
    this.windows.clear();
  }
}

export const passwordResetRateLimiter = new FixedWindowRateLimiter(
  10,
  15 * 60 * 1_000
);

export const accountDeletionRateLimiter = new FixedWindowRateLimiter(
  3,
  60 * 60 * 1_000
);
