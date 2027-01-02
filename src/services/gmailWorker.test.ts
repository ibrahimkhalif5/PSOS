import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gmailWorkerConfig } from '../config/gmailWorker.js';
import { nextGmailRun } from './gmailSchedule.js';
import { runGmailWorkerBatch, startGmailWorker } from './gmailWorker.js';
import { logger } from '../lib/logger.js';

const { find, sync } = vi.hoisted(() => ({ find: vi.fn(), sync: vi.fn() }));
vi.mock('../models/GmailConnection.js', () => ({ GmailConnectionModel: { find } }));
vi.mock('./gmailSync.js', () => ({ gmailSynchronization: sync }));
vi.mock('../lib/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));

const config = gmailWorkerConfig({ GMAIL_SYNC_WORKER_ENABLED: 'true', GMAIL_SYNC_INTERVAL_MS: '60000' });

describe('automatic Gmail scheduling', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    find.mockReturnValue({
      sort: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), select: vi.fn().mockReturnThis(),
      lean: async () => Array.from({ length: 4 }, (_, i) => ({
        _id: 'private-id-' + i, user: 'private-user', monitoringRevision: 1
      }))
    });
    sync.mockResolvedValue({ status: 'ok', sync: { hasMore: false } });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('starts no timers or database queries by default', async () => {
    expect(gmailWorkerConfig({})).toMatchObject({ enabled: false, intervalMs: 900000 });
    const stop = startGmailWorker(gmailWorkerConfig({}));
    await vi.advanceTimersByTimeAsync(900000);
    expect(find).not.toHaveBeenCalled();
    await stop();
  });

  it('validates explicit limits and permits a 60 second controlled interval', () => {
    expect(config.intervalMs).toBe(60000);
    for (const [name, value] of [
      ['WORKER_ENABLED', 'yes'], ['INTERVAL_MS', '59999'], ['TICK_MS', '0'], ['WORKER_CONCURRENCY', '6'],
      ['BATCH_SIZE', '-1'], ['RETRY_LIMIT', '99'], ['BACKOFF_MS', 'bad'], ['MAX_BACKOFF_MS', '10'],
      ['LEASE_GRACE_MS', '0'], ['LOOKBACK_MS', '86400001'], ['SHUTDOWN_MS', '1'], ['CONTINUATION_MS', '0']
    ]) expect(() => gmailWorkerConfig({ ['GMAIL_SYNC_' + name]: value })).toThrow();
  });

  it('bounds exponential delay, adds jitter and respects a later provider minimum', () => {
    const next = (n: number) => nextGmailRun(config, true, n, 'timeout', undefined, 0, () => 0.5);
    expect(next(1).nextRunAt?.getTime()).toBe(63000);
    expect(next(2).nextRunAt?.getTime()).toBe(126000);
    expect(next(5).paused).toBe(true);
    expect(nextGmailRun({ ...config, maxBackoffMs: 80000 }, true, 3, 'timeout', undefined, 0).nextRunAt?.getTime()).toBe(80000);
    expect(nextGmailRun(config, true, 1, 'rate_limited', new Date(180000), 0).nextRunAt?.getTime()).toBe(180000);
    expect(nextGmailRun(config, true, 0, undefined, undefined, 0).nextRunAt?.getTime()).toBe(30000);
  });

  it('bounds parallel work and never schedules a second batch during a slow pass', async () => {
    let current = 0;
    let peak = 0;
    sync.mockImplementation(async () => {
      peak = Math.max(peak, ++current);
      await new Promise(resolve => setTimeout(resolve, config.tickMs * 2));
      current--;
      return { status: 'ok', sync: { hasMore: true } };
    });
    const stop = startGmailWorker(config);
    await vi.advanceTimersByTimeAsync(config.tickMs * 4);
    expect(find).toHaveBeenCalledTimes(1);
    expect(peak).toBe(config.concurrency);
    expect(sync).toHaveBeenCalledTimes(4);
    await stop();
    await vi.advanceTimersByTimeAsync(config.tickMs * 2);
    expect(find).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain('private');
  });

  it('stops assigning work and bounds shutdown even when a dependency hangs', async () => {
    sync.mockImplementation(() => new Promise(() => {}));
    const stop = startGmailWorker(config);
    await vi.advanceTimersByTimeAsync(1);
    const done = stop();
    expect(sync.mock.calls[0][3].signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(config.shutdownMs);
    await done;
    expect(sync).toHaveBeenCalledTimes(config.concurrency);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('counts operational failures without logging raw provider errors or retrying inside a batch', async () => {
    sync.mockRejectedValue(new Error('private-provider-details'));
    const result = await runGmailWorkerBatch(config, new AbortController().signal);
    expect(result.failed).toBe(4);
    expect(sync).toHaveBeenCalledTimes(4);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
