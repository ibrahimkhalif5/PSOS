import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const { authenticateUserMock, getDashboardMock } = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  getDashboardMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/dashboard.js', () => ({
  getDashboardForUser: getDashboardMock
}));

import { app } from '../app.js';

const user = {
  id: '65f1a4b2c3d4e5f678901234',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.test',
  emailVerified: true
};

async function authenticatedClient() {
  authenticateUserMock.mockResolvedValue({
    status: 'authenticated',
    user
  });
  const client = request.agent(app);
  const response = await client
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: 'valid-password' });
  expect(response.status).toBe(200);
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('dashboard route', () => {
  it('requires an authenticated ParentSOS session', async () => {
    const response = await request(app).get('/api/dashboard/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
    expect(getDashboardMock).not.toHaveBeenCalled();
  });

  it('uses the session user and returns the dashboard data envelope', async () => {
    const client = await authenticatedClient();
    const dashboard = {
      account: { id: user.id, displayName: 'Maya Chen' },
      household: null,
      gmail: { connectedAccountCount: 0 },
      calendar: { optional: true },
      summaryPreferences: { configured: false },
      setup: { complete: true, steps: [], incompleteSteps: [] },
      sections: { recentlyFound: { status: 'not_implemented', items: [] } }
    };
    getDashboardMock.mockResolvedValue(dashboard);

    const response = await client
      .get('/api/dashboard/me')
      .query({ userId: '65f1a4b2c3d4e5f678901235' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: dashboard });
    expect(getDashboardMock).toHaveBeenCalledWith(user.id);
  });

  it('treats a session whose account no longer exists as unauthenticated', async () => {
    const client = await authenticatedClient();
    getDashboardMock.mockResolvedValue(null);

    const response = await client.get('/api/dashboard/me');

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('UNAUTHENTICATED');
  });
});
