import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const { authenticateUserMock, getPreferencesMock, updatePreferencesMock } =
  vi.hoisted(() => ({
    authenticateUserMock: vi.fn(),
    getPreferencesMock: vi.fn(),
    updatePreferencesMock: vi.fn()
  }));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/summaryPreferences.js', () => ({
  getSummaryPreferences: getPreferencesMock,
  updateSummaryPreferences: updatePreferencesMock
}));

import { app } from '../app.js';

const primary = {
  id: '65f1a4b2c3d4e5f678901234',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.com',
  emailVerified: true
};
const coParent = {
  id: '65f1a4b2c3d4e5f678901235',
  firstName: 'Alex',
  lastName: 'Chen',
  email: 'alex@example.com',
  emailVerified: true
};

const dailyInput = {
  frequency: 'daily',
  deliveryTime: '08:00',
  timeZone: 'America/Toronto',
  weeklyDay: null,
  enabled: true
};

function view(preferences: Record<string, unknown>, nextSummaryAt: string | null = null) {
  return {
    preferences,
    nextSummaryAt,
    deliverySchedulingActive: false
  };
}

async function authenticatedClient(user: typeof primary) {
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

describe('summary preference routes', () => {
  it('requires a session for both endpoints', async () => {
    const get = await request(app).get('/api/summary-preferences/me');
    const update = await request(app)
      .put('/api/summary-preferences/me')
      .send(dailyInput);

    expect(get.status).toBe(401);
    expect(update.status).toBe(401);
    expect(getPreferencesMock).not.toHaveBeenCalled();
    expect(updatePreferencesMock).not.toHaveBeenCalled();
  });

  it('returns settings for the session user and ignores client-supplied user IDs', async () => {
    const client = await authenticatedClient(primary);
    const defaults = view({
      frequency: 'weekly',
      deliveryTime: '18:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'monday',
      enabled: false
    });
    getPreferencesMock.mockResolvedValue(defaults);

    const response = await client
      .get('/api/summary-preferences/me')
      .query({ userId: coParent.id });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: defaults });
    expect(getPreferencesMock).toHaveBeenCalledWith(primary.id);
  });

  it('saves independent preferences for the primary parent and co-parent', async () => {
    const primaryClient = await authenticatedClient(primary);
    const coParentClient = await authenticatedClient(coParent);
    updatePreferencesMock.mockImplementation(
      async (userId: string, preferences: Record<string, unknown>) =>
        view(
          preferences,
          userId === primary.id
            ? '2026-01-15T13:00:00.000Z'
            : '2026-01-18T23:00:00.000Z'
        )
    );
    const weeklyInput = {
      frequency: 'weekly',
      deliveryTime: '18:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'sunday',
      enabled: true
    };

    const primaryResponse = await primaryClient
      .put('/api/summary-preferences/me')
      .set('Origin', 'http://localhost:3000')
      .send(dailyInput);
    const coParentResponse = await coParentClient
      .put('/api/summary-preferences/me')
      .set('Origin', 'http://localhost:3000')
      .send(weeklyInput);

    expect(primaryResponse.status).toBe(200);
    expect(coParentResponse.status).toBe(200);
    expect(updatePreferencesMock).toHaveBeenNthCalledWith(
      1,
      primary.id,
      dailyInput
    );
    expect(updatePreferencesMock).toHaveBeenNthCalledWith(
      2,
      coParent.id,
      weeklyInput
    );
    expect(primaryResponse.body.data.preferences).toMatchObject({
      frequency: 'daily',
      weeklyDay: null
    });
    expect(coParentResponse.body.data.preferences).toMatchObject({
      frequency: 'weekly',
      weeklyDay: 'sunday'
    });
  });

  it('rejects invalid preferences and disallowed origins', async () => {
    const client = await authenticatedClient(primary);
    const invalid = await client
      .put('/api/summary-preferences/me')
      .set('Origin', 'http://localhost:3000')
      .send({ ...dailyInput, timeZone: 'Not/A_Timezone' });
    const disallowed = await client
      .put('/api/summary-preferences/me')
      .set('Origin', 'https://other.example')
      .send(dailyInput);

    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(disallowed.status).toBe(403);
    expect(disallowed.body.error.code).toBe('ORIGIN_NOT_ALLOWED');
    expect(updatePreferencesMock).not.toHaveBeenCalled();
  });
});
