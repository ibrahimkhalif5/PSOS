// Server-side limits only. Requests cannot override search scope or work budgets.
export function gmailSyncLimits(env: NodeJS.ProcessEnv = process.env) {
  function limit(name: string, fallback: number, maximum: number) {
    const raw = env['GMAIL_SYNC_' + name];
    if (raw === undefined) return fallback;
    const n = Number(raw);
    if (!Number.isSafeInteger(n) || n < 1 || n > maximum) throw new Error('Invalid Gmail synchronization limits.');
    return n;
  }
  return {
    windowMs: limit('WINDOW_MINUTES', 1440, 10080) * 60000,
    pages: limit('MAX_PAGES', 8, 50),
    candidates: limit('MAX_CANDIDATES', 40, 200),
    concurrency: limit('CONCURRENCY', 3, 5),
    durationMs: limit('TIMEOUT_MS', 20000, 60000)
  };
}
