import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import { logger } from '../lib/logger.js';
import { authenticateUserWithEmailPassword } from '../services/authenticateUser.js';
import { resolveHouseholdAccess } from '../services/householdAccess.js';
import { createManualSource, getSource, listSources } from '../services/sources.js';

vi.mock('../services/authenticateUser.js', () => ({ authenticateUserWithEmailPassword: vi.fn() }));
vi.mock('../services/householdAccess.js', () => ({ resolveHouseholdAccess: vi.fn() }));
vi.mock('../services/sources.js', () => ({
  createManualSource: vi.fn(), getSource: vi.fn(), listSources: vi.fn()
}));
vi.mock('../lib/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const userId = '65f1a4b2c3d4e5f678901234';
const household = { id: '65f1a4b2c3d4e5f678901240', createdAt: new Date(), updatedAt: new Date() };
const note = { kind: 'note', text: '  Test\r\nnotice  ', submissionApproved: true };
const summary = {
  id: '65f1a4b2c3d4e5f678901245', kind: 'note', title: undefined,
  processingStatus: 'not_started', createdAt: new Date()
} as const;
const url = '/api/sources';
const origin = 'http://localhost:3000';

async function login() {
  const user = { id: userId, firstName: 'Test', email: 'owner@example.com', emailVerified: true };
  vi.mocked(authenticateUserWithEmailPassword).mockResolvedValue({ status: 'authenticated', user });
  const client = request.agent(app);
  await client.post('/api/auth/login').set('Origin', origin)
    .send({ email: user.email, password: 'synthetic-password' }).expect(200);
  return client;
}

describe('manual sources', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(resolveHouseholdAccess).mockResolvedValue({ household, role: 'owner' });
  });

  it('requires a session on all three endpoints', async () => {
    await request(app).post(url).send(note).expect(401);
    await request(app).get(url).expect(401);
    await request(app).get(url + '/' + summary.id).expect(401);
    expect(resolveHouseholdAccess).not.toHaveBeenCalled();
  });

  it('authorizes attachments before parsing and fails closed when disabled', async () => {
    const upload = url + '/upload';
    const download = url + '/' + summary.id + '/attachments/' + summary.id + '/download';
    await request(app).post(upload).set('Origin', origin).type('json').send('{').expect(401);
    await request(app).get(download).expect(401);
    const client = await login();
    await client.post(upload).set('Origin', 'https://invalid.example').expect(403);
    expect(resolveHouseholdAccess).not.toHaveBeenCalled();
    await client.post(upload).set('Origin', origin).expect(503);
    await client.get(download).expect(503);
    vi.mocked(resolveHouseholdAccess).mockResolvedValue({ household, role: 'coparent' });
    await client.post(upload).set('Origin', origin).expect(403);
    await client.get(download).expect(403);
  });

  it('enforces origin before access', async () => {
    const client = await login();
    await client.post(url).set('Origin', 'https://other.example').send(note).expect(403);
    await client.get(url).set('Sec-Fetch-Site', 'cross-site').expect(403);
    expect(resolveHouseholdAccess).not.toHaveBeenCalled();
  });

  it('rechecks membership and denies co-parents and users without a household', async () => {
    const client = await login();
    vi.mocked(resolveHouseholdAccess).mockResolvedValue({ household, role: 'coparent' });
    await client.post(url).send(note).expect(403);
    await client.get(url).expect(403);
    await client.get(url + '/' + summary.id).expect(403);
    vi.mocked(resolveHouseholdAccess).mockResolvedValue(null);
    await client.get(url).expect(404);
    expect(createManualSource).not.toHaveBeenCalled();
    expect(listSources).not.toHaveBeenCalled();
    expect(getSource).not.toHaveBeenCalled();
  });

  it.each(['note', 'typed_document'] as const)('accepts an approved %s', async (kind) => {
    const client = await login();
    vi.mocked(createManualSource).mockResolvedValue({ status: 'created', source: { ...summary, kind } });
    const input = { ...note, kind };
    const result = await client.post(url).set('Origin', origin).send(input).expect(201);
    expect(createManualSource).toHaveBeenCalledWith(household.id, userId, input);
    expect(result.body.data.source).toMatchObject({ kind, id: summary.id });
    expect(result.body.data.source).not.toHaveProperty('text');
    expect(result.headers['cache-control']).toBe('no-store');
  });

  it('rejects missing approval, injected ownership, malformed JSON and oversized requests', async () => {
    const client = await login();
    const result = await client.post(url).send({ kind: 'note', text: 'sample' }).expect(400);
    expect(result.body.error.details.submissionApproved).toBeTruthy();
    await client.post(url).send({ ...note, kind: 'gmail_email' }).expect(400);
    await client.post(url).send({ ...note, gmail: { messageId: 'forged' } }).expect(400);
    await client.post(url).send({ ...note, householdId: household.id }).expect(400);
    await client.post(url).type('json').send('{').expect(400);
    await client.post(url).send({ ...note, text: 'a'.repeat(1048576) }).expect(413);
    await client.get(url + '?cursor=broken').expect(400);
    expect(createManualSource).not.toHaveBeenCalled();
  });

  it('maps conflicts and concurrent household deletion', async () => {
    const client = await login();
    vi.mocked(createManualSource).mockResolvedValueOnce({ status: 'duplicate' })
      .mockResolvedValueOnce({ status: 'household-missing' });
    const duplicate = await client.post(url).send(note).expect(409);
    expect(duplicate.body.error.code).toBe('SOURCE_DUPLICATE');
    await client.post(url).send(note).expect(404);
  });

  it('scopes pagination and details to the resolved household', async () => {
    const client = await login();
    vi.mocked(listSources).mockResolvedValue({ sources: [{ ...summary, attachmentCount: 0 }], nextCursor: null });
    vi.mocked(getSource).mockResolvedValueOnce({ ...summary, text: note.text }).mockResolvedValue(null);
    const list = await client.get(url + '?limit=1').expect(200);
    expect(listSources).toHaveBeenCalledWith(household.id, { limit: 1 }, userId);
    expect(list.body.data.sources[0]).not.toHaveProperty('text');
    const result = await client.get(url + '/' + summary.id).expect(200);
    expect(getSource).toHaveBeenCalledWith(household.id, summary.id, userId);
    expect(result.body.data.source.text).toBe(note.text);
    const absent = await client.get(url + '/' + household.id).expect(404);
    expect(absent.body.error.code).toBe('SOURCE_NOT_FOUND');
  });

  it('keeps private URLs and database error details out of logs and responses', async () => {
    const client = await login();
    vi.mocked(createManualSource).mockRejectedValue(new Error('sensitive-data'));
    const result = await client.post(url).send({ ...note, text: 'sensitive-data' }).expect(500);
    await client.get(url + '?cursor=sensitive-data').expect(400);
    expect(result.text).not.toContain('sensitive-data');
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('sensitive-data');
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain('sensitive-data');
  });
});
