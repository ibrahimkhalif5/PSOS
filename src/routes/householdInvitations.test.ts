import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  authenticateUserMock,
  resolveHouseholdAccessMock,
  createHouseholdInvitationMock,
  acceptHouseholdInvitationMock,
  listHouseholdInvitationStatusMock,
  cancelHouseholdInvitationMock,
  removeHouseholdCoParentMock
} = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  resolveHouseholdAccessMock: vi.fn(),
  createHouseholdInvitationMock: vi.fn(),
  acceptHouseholdInvitationMock: vi.fn(),
  listHouseholdInvitationStatusMock: vi.fn(),
  cancelHouseholdInvitationMock: vi.fn(),
  removeHouseholdCoParentMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/householdAccess.js', () => ({
  resolveHouseholdAccess: resolveHouseholdAccessMock
}));

vi.mock('../services/householdInvitations.js', () => ({
  createHouseholdInvitation: createHouseholdInvitationMock,
  acceptHouseholdInvitation: acceptHouseholdInvitationMock,
  listHouseholdInvitationStatus: listHouseholdInvitationStatusMock,
  cancelHouseholdInvitation: cancelHouseholdInvitationMock,
  removeHouseholdCoParent: removeHouseholdCoParentMock
}));

import { app } from '../app.js';

const owner = {
  id: '65f1a4b2c3d4e5f678901234',
  firstName: 'Maya',
  lastName: 'Chen',
  email: 'maya@example.test',
  emailVerified: true
};
const coParent = {
  id: '65f1a4b2c3d4e5f678901235',
  firstName: 'Alex',
  lastName: 'Chen',
  email: 'alex@example.test',
  emailVerified: true
};
const household = {
  id: '65f1a4b2c3d4e5f678901236',
  name: 'Chen Household'
};
const invitation = {
  id: '65f1a4b2c3d4e5f678901237',
  email: 'alex@example.test',
  status: 'pending',
  createdAt: '2026-11-26T20:00:00.000Z',
  expiresAt: '2026-12-03T20:00:00.000Z'
};

async function loginAs(user: typeof owner) {
  authenticateUserMock.mockResolvedValue({ status: 'authenticated', user });
  const client = request.agent(app);
  const response = await client
    .post('/api/auth/login')
    .set('Origin', 'http://localhost:3000')
    .send({ email: user.email, password: 'synthetic-password' });
  expect(response.status).toBe(200);
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  resolveHouseholdAccessMock.mockResolvedValue({
    household,
    role: 'owner'
  });
  createHouseholdInvitationMock.mockResolvedValue({
    status: 'created',
    invitation
  });
  acceptHouseholdInvitationMock.mockResolvedValue({ status: 'accepted' });
  listHouseholdInvitationStatusMock.mockResolvedValue({
    invitations: [invitation],
    coParent: null
  });
  cancelHouseholdInvitationMock.mockResolvedValue({ status: 'cancelled' });
  removeHouseholdCoParentMock.mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('co-parent invitation routes', () => {
  it('requires an authenticated session for each protected operation', async () => {
    const responses = await Promise.all([
      request(app)
        .post('/api/households/invitations')
        .set('Origin', 'http://localhost:3000')
        .send({ email: coParent.email }),
      request(app).get('/api/households/invitations'),
      request(app)
        .post('/api/household-invitations/accept')
        .set('Origin', 'http://localhost:3000')
        .send({ token: Buffer.alloc(32, 4).toString('base64url') }),
      request(app)
        .delete(`/api/households/invitations/${invitation.id}`)
        .set('Origin', 'http://localhost:3000'),
      request(app)
        .delete('/api/households/co-parent')
        .set('Origin', 'http://localhost:3000')
    ]);

    expect(responses.map((response) => response.status)).toEqual([
      401,
      401,
      401,
      401,
      401
    ]);
    expect(createHouseholdInvitationMock).not.toHaveBeenCalled();
    expect(acceptHouseholdInvitationMock).not.toHaveBeenCalled();
  });

  it('lets the owner send an invitation using normalized session-derived ownership', async () => {
    const client = await loginAs(owner);

    const response = await client
      .post('/api/households/invitations')
      .set('Origin', 'http://localhost:3000')
      .send({ email: ' Alex@Example.Test ' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ data: { invitation } });
    expect(JSON.stringify(response.body)).not.toContain('token');
    expect(createHouseholdInvitationMock).toHaveBeenCalledWith(
      owner.id,
      household.id,
      'alex@example.test',
      household.name
    );
  });

  it('returns a specific self-invitation validation error for the authenticated email', async () => {
    const client = await loginAs(owner);
    createHouseholdInvitationMock.mockResolvedValue({
      status: 'self-invitation'
    });

    const response = await client
      .post('/api/households/invitations')
      .set('Origin', 'http://localhost:3000')
      .send({ email: '  MAYA@Example.Test ' });

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: 'SELF_INVITATION_NOT_ALLOWED',
      message: "You cannot invite yourself. Please enter another parent's email address."
    });
    expect(createHouseholdInvitationMock).toHaveBeenCalledWith(
      owner.id,
      household.id,
      'maya@example.test',
      household.name
    );
  });

  it('denies co-parents owner-only invitation administration', async () => {
    const client = await loginAs(coParent);
    resolveHouseholdAccessMock.mockResolvedValue({
      household,
      role: 'coparent'
    });

    const create = await client
      .post('/api/households/invitations')
      .set('Origin', 'http://localhost:3000')
      .send({ email: 'another@example.test' });
    const list = await client.get('/api/households/invitations');
    const cancel = await client
      .delete(`/api/households/invitations/${invitation.id}`)
      .set('Origin', 'http://localhost:3000');
    const remove = await client
      .delete('/api/households/co-parent')
      .set('Origin', 'http://localhost:3000');

    expect([create.status, list.status, cancel.status, remove.status]).toEqual([
      403,
      403,
      403,
      403
    ]);
    expect(createHouseholdInvitationMock).not.toHaveBeenCalled();
    expect(listHouseholdInvitationStatusMock).not.toHaveBeenCalled();
    expect(cancelHouseholdInvitationMock).not.toHaveBeenCalled();
    expect(removeHouseholdCoParentMock).not.toHaveBeenCalled();
  });

  it('lists invitation and membership status without exposing token data', async () => {
    const client = await loginAs(owner);
    const status = {
      invitations: [invitation],
      coParent: {
        status: 'accepted',
        user: { id: coParent.id, email: coParent.email },
        acceptedAt: '2026-11-26T20:00:00.000Z',
        removedAt: null
      }
    };
    listHouseholdInvitationStatusMock.mockResolvedValue(status);

    const response = await client.get('/api/households/invitations');

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(status);
    expect(JSON.stringify(response.body)).not.toContain('tokenHash');
    expect(listHouseholdInvitationStatusMock).toHaveBeenCalledWith(
      household.id
    );
  });

  it('accepts a verified session token from the body and rejects token fields in the response', async () => {
    const client = await loginAs(coParent);
    const token = Buffer.alloc(32, 4).toString('base64url');

    const response = await client
      .post('/api/household-invitations/accept')
      .set('Origin', 'http://localhost:3000')
      .send({ token });

    expect(response.status).toBe(200);
    expect(response.body.data.accepted).toBe(true);
    expect(JSON.stringify(response.body)).not.toContain(token);
    expect(acceptHouseholdInvitationMock).toHaveBeenCalledWith(
      coParent.id,
      token
    );

    const invalid = await client
      .post('/api/household-invitations/accept')
      .set('Origin', 'http://localhost:3000')
      .send({ token, userId: owner.id });
    expect(invalid.status).toBe(400);
    expect(acceptHouseholdInvitationMock).toHaveBeenCalledTimes(1);
  });

  it('maps wrong account, invalid invitation, and membership conflicts safely', async () => {
    const client = await loginAs(coParent);
    const token = Buffer.alloc(32, 4).toString('base64url');
    const accept = () =>
      client
        .post('/api/household-invitations/accept')
        .set('Origin', 'http://localhost:3000')
        .send({ token });

    acceptHouseholdInvitationMock.mockResolvedValueOnce({
      status: 'email-mismatch'
    });
    expect((await accept()).status).toBe(403);

    acceptHouseholdInvitationMock.mockResolvedValueOnce({
      status: 'invalid-token'
    });
    expect((await accept()).status).toBe(400);

    acceptHouseholdInvitationMock.mockResolvedValueOnce({
      status: 'membership-conflict'
    });
    expect((await accept()).status).toBe(409);
  });

  it('cancels a pending invitation and removes only the owner’s co-parent', async () => {
    const client = await loginAs(owner);

    const cancelled = await client
      .delete(`/api/households/invitations/${invitation.id}`)
      .set('Origin', 'http://localhost:3000');
    const removed = await client
      .delete('/api/households/co-parent')
      .set('Origin', 'http://localhost:3000');

    expect(cancelled.status).toBe(204);
    expect(removed.status).toBe(204);
    expect(cancelHouseholdInvitationMock).toHaveBeenCalledWith(
      household.id,
      invitation.id
    );
    expect(removeHouseholdCoParentMock).toHaveBeenCalledWith(household.id);
  });
});
