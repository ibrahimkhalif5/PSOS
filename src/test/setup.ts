import { vi } from 'vitest';

process.env.SESSION_SECRET = 'test-only-session-secret-never-used-outside-tests';
process.env.FRONTEND_ORIGIN = 'http://localhost:3000';

vi.mock('connect-mongo', async () => {
  const expressSession =
    await vi.importActual<typeof import('express-session')>('express-session');

  return {
    default: {
      create: () => new expressSession.MemoryStore()
    }
  };
});
