const formatMessage = (...args: unknown[]) =>
  args
    .map((arg) => {
      if (typeof arg === 'string') return arg;
      try {
        return JSON.stringify(arg);
      } catch {
        return String(arg);
      }
    })
    .join(' ');

export const logger = {
  info: (...args: unknown[]) => console.log(`[INFO] ${new Date().toISOString()} ${formatMessage(...args)}`),
  warn: (...args: unknown[]) => console.warn(`[WARN] ${new Date().toISOString()} ${formatMessage(...args)}`),
  error: (...args: unknown[]) => console.error(`[ERROR] ${new Date().toISOString()} ${formatMessage(...args)}`)
};
