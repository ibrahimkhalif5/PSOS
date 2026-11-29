import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  authenticateUserMock,
  createHouseholdMock,
  resolveHouseholdAccessMock
} = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  createHouseholdMock: vi.fn(),
  resolveHouseholdAccessMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/households.js', () => ({
  createHousehold: createHouseholdMock
}));

vi.mock('../services/householdAccess.js', () => ({
  resolveHouseholdAccess: resolveHouseholdAccessMock
}));

import { app } from '../app.js';

const userA = {
  id: '65f1a4b2c3d4e5f678901234',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.com',
  emailVerified: true
};
const userB = {
  id: '65f1a4b2c3d4e5f678901236',
  firstName: 'Alex',
  lastName: 'Chen',
  email: 'alex@example.com',
  emailVerified: true
};
const householdA = {
  id: '65f1a4b2c3d4e5f678901235',
  name: 'Chen Household',
  cityProvince: 'Toronto, Ontario',
  postalCode: 'M1L 0C4',
  createdAt: '2026-11-25T12:00:00.000Z',
  updatedAt: '2026-11-25T12:00:00.000Z'
};
const householdB = {
  ...householdA,
  id: '65f1a4b2c3d4e5f678901237',
  name: 'Other Household'
};

beforeEach(() => {
  authenticateUserMock.mockReset();
  createHouseholdMock.mockReset();
  resolveHouseholdAccessMock.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function loginAs(user: typeof userA) {
  authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
  const client = request.agent(app);
  const response = await client
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: 'synthetic-password' });

  expect(response.status).toBe(200);
  return client;
}

describe('household routes', () => {
  it('requires an authenticated session for creation and retrieval', async () => {
    const create = await request(app)
      .post('/api/households')
      .send({});
    const retrieve = await request(app).get('/api/households/me');

    expect(create.status).toBe(401);
    expect(retrieve.status).toBe(401);
    expect(createHouseholdMock).not.toHaveBeenCalled();
    expect(resolveHouseholdAccessMock).not.toHaveBeenCalled();
  });

  it('creates a household using the session owner and optional setup fields', async () => {
    const client = await loginAs(userA);
    const input = {
      name: ' Chen Household ',
      cityProvince: ' Toronto, Ontario ',
      postalCode: ' M1L 0C4 '
    };
    createHouseholdMock.mockResolvedValue({
      status: 'created',
      household: householdA
    });

    const response = await client
      .post('/api/households')
      .set('Origin', 'http://localhost:3000')
      .send(input);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ data: { household: householdA } });
    expect(createHouseholdMock).toHaveBeenCalledWith(userA.id, {
      name: 'Chen Household',
      cityProvince: 'Toronto, Ontario',
      postalCode: 'M1L 0C4'
    });
    expect(response.body.data.household).not.toHaveProperty('ownerUserId');
  });

  it('does not accept an owner identifier from the client', async () => {
    const client = await loginAs(userA);

    const response = await client
      .post('/api/households')
      .send({ ownerUserId: userB.id });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(createHouseholdMock).not.toHaveBeenCalled();
  });

  it('returns a conflict when the account already has a household', async () => {
    const client = await loginAs(userA);
    createHouseholdMock.mockResolvedValue({ status: 'already-exists' });

    const response = await client
      .post('/api/households')
      .send({ name: 'Another Household' });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('HOUSEHOLD_ALREADY_EXISTS');
    expect(response.body.error.message).not.toContain(userA.email);
  });

  it('returns the owner household associated with the current session', async () => {
    const clientA = await loginAs(userA);
    const clientB = await loginAs(userB);
    resolveHouseholdAccessMock.mockImplementation(async (userId: string) =>
      userId === userA.id
        ? { household: householdA, role: 'owner' }
        : { household: householdB, role: 'owner' }
    );

    const responseA = await clientA
      .get('/api/households/me')
      .query({ ownerUserId: userB.id });
    const responseB = await clientB.get('/api/households/me');

    expect(responseA.status).toBe(200);
    expect(responseA.body.data.household).toEqual(householdA);
    expect(responseB.status).toBe(200);
    expect(responseB.body.data.household).toEqual(householdB);
    expect(resolveHouseholdAccessMock).toHaveBeenNthCalledWith(1, userA.id);
    expect(resolveHouseholdAccessMock).toHaveBeenNthCalledWith(2, userB.id);
  });

  it('returns the existing household to an accepted co-parent', async () => {
    const client = await loginAs(userB);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'coparent'
    });

    const response = await client.get('/api/households/me');

    expect(response.status).toBe(200);
    expect(response.body.data.household).toEqual(householdA);
    expect(resolveHouseholdAccessMock).toHaveBeenCalledWith(userB.id);
  });

  it('returns not found when the authenticated user has not created a household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue(null);

    const response = await client.get('/api/households/me');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('HOUSEHOLD_NOT_FOUND');
    expect(resolveHouseholdAccessMock).toHaveBeenCalledWith(userA.id);
  });
});
