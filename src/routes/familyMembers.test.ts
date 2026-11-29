import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';

const {
  authenticateUserMock,
  resolveHouseholdAccessMock,
  createFamilyMemberMock,
  listFamilyMembersMock,
  getFamilyMemberMock,
  updateFamilyMemberMock,
  deleteFamilyMemberMock
} = vi.hoisted(() => ({
  authenticateUserMock: vi.fn(),
  resolveHouseholdAccessMock: vi.fn(),
  createFamilyMemberMock: vi.fn(),
  listFamilyMembersMock: vi.fn(),
  getFamilyMemberMock: vi.fn(),
  updateFamilyMemberMock: vi.fn(),
  deleteFamilyMemberMock: vi.fn()
}));

vi.mock('../services/authenticateUser.js', () => ({
  authenticateUserWithEmailPassword: authenticateUserMock,
  getAuthenticatedUserProfile: vi.fn()
}));

vi.mock('../services/householdAccess.js', () => ({
  resolveHouseholdAccess: resolveHouseholdAccessMock
}));

vi.mock('../services/familyMembers.js', () => ({
  createFamilyMember: createFamilyMemberMock,
  listFamilyMembers: listFamilyMembersMock,
  getFamilyMember: getFamilyMemberMock,
  updateFamilyMember: updateFamilyMemberMock,
  deleteFamilyMember: deleteFamilyMemberMock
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
  id: '65f1a4b2c3d4e5f678901240',
  name: 'Chen Household'
};
const householdB = {
  id: '65f1a4b2c3d4e5f678901241',
  name: 'Other Household'
};
const memberA = {
  id: '65f1a4b2c3d4e5f678901242',
  name: 'Ella',
  nickname: 'Ellie',
  relationship: 'child',
  school: 'Maple Grove School',
  createdAt: '2026-11-25T12:00:00.000Z',
  updatedAt: '2026-11-25T12:00:00.000Z'
};
const memberB = {
  ...memberA,
  id: '65f1a4b2c3d4e5f678901243',
  name: 'Another household member'
};

beforeEach(() => {
  authenticateUserMock.mockReset();
  resolveHouseholdAccessMock.mockReset();
  createFamilyMemberMock.mockReset();
  listFamilyMembersMock.mockReset();
  getFamilyMemberMock.mockReset();
  updateFamilyMemberMock.mockReset();
  deleteFamilyMemberMock.mockReset();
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

describe('family member routes', () => {
  it('requires an authenticated session for every endpoint', async () => {
    const responses = await Promise.all([
      request(app).post('/api/family-members').send({ name: 'Ella' }),
      request(app).get('/api/family-members'),
      request(app).get(`/api/family-members/${memberA.id}`),
      request(app).patch(`/api/family-members/${memberA.id}`).send({ name: 'Ellie' }),
      request(app).delete(`/api/family-members/${memberA.id}`)
    ]);

    expect(responses.map((response) => response.status)).toEqual([
      401,
      401,
      401,
      401,
      401
    ]);
    expect(resolveHouseholdAccessMock).not.toHaveBeenCalled();
    expect(createFamilyMemberMock).not.toHaveBeenCalled();
    expect(listFamilyMembersMock).not.toHaveBeenCalled();
    expect(getFamilyMemberMock).not.toHaveBeenCalled();
    expect(updateFamilyMemberMock).not.toHaveBeenCalled();
    expect(deleteFamilyMemberMock).not.toHaveBeenCalled();
  });

  it('rejects authenticated users who have not created a household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue(null);

    const response = await client.get('/api/family-members');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('HOUSEHOLD_NOT_FOUND');
    expect(listFamilyMembersMock).not.toHaveBeenCalled();
  });

  it('adds a valid member to the current household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    createFamilyMemberMock.mockResolvedValue(memberA);

    const response = await client
      .post('/api/family-members')
      .send({
        name: ' Ella ',
        nickname: ' Ellie ',
        relationship: 'child',
        school: ' Maple Grove School '
      });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ data: { familyMember: memberA } });
    expect(createFamilyMemberMock).toHaveBeenCalledWith(householdA.id, {
      name: 'Ella',
      nickname: 'Ellie',
      relationship: 'child',
      school: 'Maple Grove School'
    });
  });

  it('allows an accepted co-parent to create, read, update, and remove family members', async () => {
    const client = await loginAs(userB);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'coparent'
    });
    createFamilyMemberMock.mockResolvedValue(memberA);
    listFamilyMembersMock.mockResolvedValue([memberA]);
    updateFamilyMemberMock.mockResolvedValue({ ...memberA, nickname: 'E' });
    deleteFamilyMemberMock.mockResolvedValue(true);

    const created = await client
      .post('/api/family-members')
      .send({ name: 'Ella' });
    const listed = await client.get('/api/family-members');
    const updated = await client
      .patch(`/api/family-members/${memberA.id}`)
      .send({ nickname: 'E' });
    const deleted = await client.delete(`/api/family-members/${memberA.id}`);

    expect(created.status).toBe(201);
    expect(listed.status).toBe(200);
    expect(updated.status).toBe(200);
    expect(deleted.status).toBe(204);
    expect(createFamilyMemberMock).toHaveBeenCalledWith(
      householdA.id,
      { name: 'Ella' }
    );
    expect(resolveHouseholdAccessMock).toHaveBeenCalledTimes(4);
  });

  it('revokes family-member access on the first request after removal', async () => {
    const client = await loginAs(userB);
    let activeMembership = true;
    resolveHouseholdAccessMock.mockImplementation(async () =>
      activeMembership ? { household: householdA, role: 'coparent' } : null
    );
    listFamilyMembersMock.mockResolvedValue([memberA]);

    const beforeRemoval = await client.get('/api/family-members');
    activeMembership = false;
    const afterRemoval = await client.get('/api/family-members');

    expect(beforeRemoval.status).toBe(200);
    expect(afterRemoval.status).toBe(404);
    expect(afterRemoval.body.error.code).toBe('HOUSEHOLD_NOT_FOUND');
    expect(listFamilyMembersMock).toHaveBeenCalledTimes(1);
  });

  it('validates missing names and rejects client-supplied household IDs', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });

    const missingName = await client.post('/api/family-members').send({});
    const clientHousehold = await client
      .post('/api/family-members')
      .send({ name: 'Ella', householdId: householdB.id });

    expect(missingName.status).toBe(400);
    expect(clientHousehold.status).toBe(400);
    expect(createFamilyMemberMock).not.toHaveBeenCalled();
  });

  it('lists only the current household members', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    listFamilyMembersMock.mockResolvedValue([memberA]);

    const response = await client.get('/api/family-members');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { familyMembers: [memberA] } });
    expect(listFamilyMembersMock).toHaveBeenCalledWith(householdA.id);
  });

  it('retrieves a member by ID within the current household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    getFamilyMemberMock.mockResolvedValue(memberA);

    const response = await client.get(`/api/family-members/${memberA.id}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ data: { familyMember: memberA } });
    expect(getFamilyMemberMock).toHaveBeenCalledWith(
      householdA.id,
      memberA.id
    );
  });

  it('does not expose a member belonging to another household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    getFamilyMemberMock.mockResolvedValue(null);

    const response = await client.get(`/api/family-members/${memberB.id}`);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('FAMILY_MEMBER_NOT_FOUND');
    expect(response.body.error.message).not.toContain(memberB.name);
    expect(getFamilyMemberMock).toHaveBeenCalledWith(
      householdA.id,
      memberB.id
    );
  });

  it('updates permitted member fields and rejects invalid input', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    updateFamilyMemberMock.mockResolvedValue({
      ...memberA,
      nickname: 'E'
    });

    const updated = await client
      .patch(`/api/family-members/${memberA.id}`)
      .send({ nickname: ' E ' });
    const invalid = await client
      .patch(`/api/family-members/${memberA.id}`)
      .send({ householdId: householdB.id });

    expect(updated.status).toBe(200);
    expect(updated.body.data.familyMember.nickname).toBe('E');
    expect(updateFamilyMemberMock).toHaveBeenCalledWith(
      householdA.id,
      memberA.id,
      { nickname: 'E' }
    );
    expect(invalid.status).toBe(400);
  });

  it('returns the same not-found response for missing update/delete targets', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    updateFamilyMemberMock.mockResolvedValue(null);
    deleteFamilyMemberMock.mockResolvedValue(false);

    const update = await client
      .patch(`/api/family-members/${memberA.id}`)
      .send({ name: 'Ellie' });
    const deletion = await client.delete(`/api/family-members/${memberA.id}`);

    expect(update.status).toBe(404);
    expect(deletion.status).toBe(404);
    expect(update.body.error.code).toBe('FAMILY_MEMBER_NOT_FOUND');
    expect(deletion.body.error.code).toBe('FAMILY_MEMBER_NOT_FOUND');
  });

  it('deletes an existing member from the current household', async () => {
    const client = await loginAs(userA);
    resolveHouseholdAccessMock.mockResolvedValue({
      household: householdA,
      role: 'owner'
    });
    deleteFamilyMemberMock.mockResolvedValue(true);

    const response = await client.delete(`/api/family-members/${memberA.id}`);

    expect(response.status).toBe(204);
    expect(deleteFamilyMemberMock).toHaveBeenCalledWith(
      householdA.id,
      memberA.id
    );
  });
});
