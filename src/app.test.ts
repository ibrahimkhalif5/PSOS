import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { app } from './app.js';

const frontendBuildExists = existsSync(
  resolve(process.cwd(), 'client/dist/index.html')
);

describe('GET /api/health', () => {
  it('returns backend health information', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('status', 'ok');
    expect(response.body).toHaveProperty('service', 'parentsos-backend');
    expect(response.body).toHaveProperty('database', 'disconnected');
    expect(response.body).toHaveProperty('timestamp');
    expect(response.headers['cross-origin-opener-policy']).toBe(
      'same-origin-allow-popups'
    );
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
  it.skipIf(!frontendBuildExists)(
    'serves the React app for the root and client-side routes',
    async () => {
      const root = await request(app).get('/').set('Accept', 'text/html');
      const nested = await request(app)
        .get('/login')
        .set('Accept', 'text/html');

      expect(root.status).toBe(200);
      expect(root.headers['content-type']).toContain('text/html');
      expect(nested.status).toBe(200);
      expect(nested.headers['content-type']).toContain('text/html');
    }
  );

  it('keeps unknown API routes as JSON 404 responses', async () => {
    const response = await request(app)
      .get('/api/not-a-real-endpoint')
      .set('Accept', 'text/html');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Route not found' });
  });
});
