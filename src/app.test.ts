import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { app } from './app.js';

const frontendIndexPath = fileURLToPath(
  new URL('../client/dist/index.html', import.meta.url)
);

describe('GET /api/health', () => {
  it('returns backend health information', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('status', 'ok');
    expect(response.body).toHaveProperty('service', 'parentsos-backend');
    expect(response.body).toHaveProperty('database', 'disconnected');
    expect(response.body).toHaveProperty('timestamp');
    expect(response.headers['cross-origin-opener-policy'])
      .toBe('same-origin-allow-popups');
  });

  it('starts and serves health without Gmail OAuth configuration', async () => {
    const keys = [
      'GOOGLE_OAUTH_CLIENT_ID',
      'GOOGLE_OAUTH_CLIENT_SECRET',
      'GOOGLE_OAUTH_CALLBACK_URL',
      'GOOGLE_CALENDAR_OAUTH_CALLBACK_URL',
      'GOOGLE_TOKEN_ENCRYPTION_KEY'
    ] as const;
    const existing = keys.map((key) => process.env[key]);
    keys.forEach((key) => delete process.env[key]);

    try {
      const response = await request(app).get('/api/health');
      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
    } finally {
      keys.forEach((key, index) => {
        const value = existing[index];
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      });
    }
  });
});

describe('frontend hosting', () => {
  it.skipIf(!existsSync(frontendIndexPath))(
    'serves the frontend at the root and on client-side routes',
    async () => {
      const rootResponse = await request(app).get('/');
      const routeResponse = await request(app).get('/about');

      expect(rootResponse.status).toBe(200);
      expect(rootResponse.text).toContain('<div id="root"></div>');
      expect(routeResponse.status).toBe(200);
      expect(routeResponse.text).toContain('<div id="root"></div>');
    }
  );

  it('keeps unknown API endpoints as JSON 404 responses', async () => {
    const response = await request(app).get('/api/not-a-real-endpoint');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Route not found' });
  });
});
