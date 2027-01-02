import mongoose, { Types, type ClientSession } from 'mongoose';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HouseholdModel } from '../models/Household.js';
import { SourceModel, sourceSchema } from '../models/Source.js';
import { validateSourcePage } from '../validation/source.js';
import { createManualSource, getSource, listSources } from './sources.js';

const householdId = new Types.ObjectId().toString();
const userId = new Types.ObjectId().toString();
const note = { kind: 'note', text: '  Line 1\r\nLine 2 ', submissionApproved: true } as const;
const session = {} as ClientSession;

afterEach(() => vi.restoreAllMocks());

function mockWrites(matchedCount = 1) {
  vi.spyOn(SourceModel, 'init').mockResolvedValue(new SourceModel());
  vi.spyOn(mongoose.connection, 'transaction').mockImplementation(async (operation) => operation(session));
  vi.spyOn(HouseholdModel, 'updateOne').mockReturnValue({
    exec: async () => ({ matchedCount })
  } as never);
  const saved: InstanceType<typeof SourceModel>[] = [];
  const keys = new Set<string>();
  vi.spyOn(SourceModel.prototype, 'save').mockImplementation(async function (
    this: InstanceType<typeof SourceModel>, options
  ) {
    expect(options).toEqual({ session });
    await this.validate();
    const key = this.householdId + ':' + this.dedupeKey;
    if (keys.has(key)) {
      throw new mongoose.mongo.MongoServerError({
        code: 11000, keyPattern: { householdId: 1, dedupeKey: 1 }
      });
    }
    keys.add(key);
    saved.push(this);
    return this;
  });
  return saved;
}

describe('source persistence', () => {
  it('enforces household uniqueness and a stable listing index without expiration', () => {
    const indexes = sourceSchema.indexes();
    expect(indexes).toContainEqual([
      { householdId: 1, dedupeKey: 1 }, expect.objectContaining({ unique: true })
    ]);
    expect(indexes).toContainEqual([{ householdId: 1, createdAt: -1, _id: -1 }, expect.anything()]);
    expect(indexes.some(([, options]) => options.expireAfterSeconds !== undefined)).toBe(false);
  });

  it('preserves originals, records approval and serializes against household deletion', async () => {
    const saved = mockWrites();
    const result = await createManualSource(householdId, userId, note);
    expect(HouseholdModel.updateOne).toHaveBeenCalledWith(
      { _id: householdId, ownerUserId: userId }, { $inc: { __v: 1 } }, { session, timestamps: false }
    );
    expect(saved[0].text).toBe(note.text);
    expect(saved[0].createdByUserId.toString()).toBe(userId);
    expect(saved[0].submissionApprovedAt).toBeInstanceOf(Date);
    expect(result).toEqual({ status: 'created', source: {
      id: saved[0].id, kind: 'note', processingStatus: 'not_started'
    } });
  });

  it('aborts creation if deletion wins the household write', async () => {
    const saved = mockWrites(0);
    await expect(createManualSource(householdId, userId, note))
      .resolves.toEqual({ status: 'household-missing' });
    expect(saved).toHaveLength(0);
  });

  it('handles concurrent index collisions, normalizing only line endings within a kind and household', async () => {
    const saved = mockWrites();
    const submissions = [note.text, note.text.replace('\r\n', '\n'), note.text.replace('\r\n', '\r')];
    const results = await Promise.all(submissions.map((text, i) =>
      createManualSource(householdId, userId, { ...note, title: String(i), text })
    ));
    expect(results.map(result => result.status).sort()).toEqual(['created', 'duplicate', 'duplicate']);
    await createManualSource(new Types.ObjectId().toString(), userId, note);
    await createManualSource(householdId, userId, { ...note, kind: 'typed_document' });
    await createManualSource(householdId, userId, { ...note, text: note.text.trim() });
    expect(saved).toHaveLength(4);
  });

  it('breaks timestamp ties by ID and excludes private fields from summaries and details', async () => {
    const record = {
      _id: new Types.ObjectId(), ...note, createdAt: new Date(), householdId, dedupeKey: 'private',
      createdByUserId: userId, processingStatus: 'not_started'
    };
    const query = {
      select: vi.fn().mockReturnThis(), sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(), lean: vi.fn().mockReturnThis(),
      exec: vi.fn().mockResolvedValueOnce([record, record]).mockResolvedValueOnce([])
        .mockResolvedValueOnce(record).mockResolvedValueOnce(null)
    };
    vi.spyOn(SourceModel, 'find').mockReturnValue(query as never);
    vi.spyOn(SourceModel, 'findOne').mockReturnValue(query as never);
    const page = await listSources(householdId, { limit: 1 });
    const id = record._id.toString();
    const summary = { id, kind: 'note', createdAt: record.createdAt, processingStatus: 'not_started' };
    expect(page.sources).toEqual([{ ...summary, attachmentCount: 0 }]);
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.limit).toHaveBeenCalledWith(2);
    const parsed = validateSourcePage({ cursor: page.nextCursor });
    if (!parsed.success) throw new Error('Cursor did not round trip');
    expect(await listSources(householdId, parsed.value)).toEqual({ sources: [], nextCursor: null });
    expect(SourceModel.find).toHaveBeenLastCalledWith({
      householdId, kind: { $in: ['note', 'typed_document', 'file'] }, $or: [
        { createdAt: { $lt: record.createdAt } },
        { createdAt: record.createdAt, _id: { $lt: id } }
      ]
    });
    expect(await getSource(householdId, id)).toEqual({ ...summary, text: note.text });
    expect(await getSource(userId, id)).toBeNull();
    expect(SourceModel.findOne).toHaveBeenLastCalledWith({ householdId: userId, _id: id, kind: { $in: ['note', 'typed_document', 'file'] } });
    expect(await getSource(householdId, 'bad')).toBeNull();
  });
});
