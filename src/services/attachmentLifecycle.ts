import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import mongoose, { Types } from 'mongoose';
import { SourceModel, type SourceAttachment } from '../models/Source.js';
import { StorageObjectModel } from '../models/StorageObject.js';
import {
  allocateFile, maxFiles, requestLimit, StorageCollision, type FileMetadata, type FileStorageService
} from '../storage/fileStorage.js';
import { validateManualSource, type ManualSourceInput } from '../validation/source.js';
import { isSourceDuplicate, lockOwnedHousehold } from './sources.js';

export interface MalwareScanner {
  scan(stream: Readable, metadata: FileMetadata): Promise<'clean' | 'rejected' | 'error'>;
}

// Internal inputs only. Routes supply verified metadata and the session-derived owner.
type Owner = { householdId: string; userId: string };
type Context = ManualSourceInput | { kind: 'file'; title?: string; submissionApproved: true };
type Part = { key: string; displayName: string; contentType: string };
const stagingWindow = 30 * 60_000;

function attachmentDedupe(context: Context, hashes: string[]) {
  const text = context.kind === 'file' ? null : context.text.replace(/\r\n?/g, '\n');
  return createHash('sha256').update(JSON.stringify([
    'attachments-v1', context.kind, text, hashes.sort()
  ])).digest('hex');
}

export class AttachmentLifecycle {
  constructor(private readonly storage: FileStorageService) {}

  private scope(owner: Owner) {
    return {
      householdId: owner.householdId, userId: owner.userId,
      location: this.storage.location, provider: this.storage.provider
    };
  }

  async stage(owner: Owner, metadata: FileMetadata, input: Readable) {
    const ref = allocateFile(metadata);
    const scope = this.scope(owner);
    await StorageObjectModel.init();
    await mongoose.connection.transaction(async session => {
      if (!await lockOwnedHousehold(owner.householdId, owner.userId, session)) {
        throw new Error('Household unavailable.');
      }
      await new StorageObjectModel({
        ...scope, _id: ref.key, claim: ref.claim, size: ref.size, sha256: ref.sha256,
        state: 'pending', dueAt: new Date(Date.now() + stagingWindow)
      }).save({ session });
    });

    // Outside the transaction. An interrupted or ambiguous write remains recoverable by key and claim.
    const stored = await this.storage.put(ref, input).catch(async error => {
      if (error instanceof StorageCollision) {
        await StorageObjectModel.updateOne({ ...scope, _id: ref.key, claim: ref.claim },
          { $set: { state: 'failed' }, $unset: { dueAt: 1 } });
      }
      throw error;
    });
    const actual = await this.storage.stat(stored);
    if (!actual || actual.sha256 !== ref.sha256 || actual.size !== ref.size ||
        actual.version !== stored.version) throw new Error('Storage verification failed.');
    const result = await StorageObjectModel.updateOne(
      { ...scope, _id: ref.key, state: 'pending', dueAt: { $gt: new Date() } },
      { $set: { state: 'staged', version: stored.version } }
    );
    if (!result.matchedCount) throw new Error('Upload cancelled.');
    return ref.key;
  }

  async scan(owner: Owner, key: string, scanner: MalwareScanner) {
    const filter = { ...this.scope(owner), _id: key, state: 'staged', scanStatus: 'pending',
      dueAt: { $gt: new Date() } } as const;
    const file = await StorageObjectModel.findOne(filter).lean();
    if (!file) throw new Error('Upload unavailable.');
    const input = await this.storage.read({
      key, claim: file.claim, version: file.version ?? undefined, size: file.size, sha256: file.sha256
    });
    let verdict: Awaited<ReturnType<MalwareScanner['scan']>> = 'error';
    try {
      const result = await scanner.scan(input, { size: file.size, sha256: file.sha256 });
      if (result === 'rejected' || (result === 'clean' && input.readableEnded)) verdict = result;
    } finally {
      input.destroy();
      const changes = verdict === 'clean' ? { scanStatus: verdict } :
        { scanStatus: verdict, state: 'cleanup' as const, dueAt: new Date() };
      const updated = await StorageObjectModel.updateOne(filter, { $set: changes });
      if (!updated.matchedCount) throw new Error('Upload cancelled.');
    }
    return verdict;
  }

  async discard(owner: Owner, keys: string[]) {
    if (!keys.length) return;
    await StorageObjectModel.updateMany({
      ...this.scope(owner), _id: { $in: keys }, state: 'staged'
    }, { $set: { state: 'cleanup', dueAt: new Date() } });
  }

  async finalize(owner: Owner, context: Context, parts: Part[], signal?: AbortSignal) {
    if (context.submissionApproved !== true ||
        (context.kind === 'file' ? 'text' in context : !validateManualSource(context).success) ||
        !parts.length || parts.length > maxFiles) throw new Error('Invalid attachment submission.');
    const keys = parts.map(part => part.key);
    const scope = this.scope(owner);
    await SourceModel.init();
    try {
      return await mongoose.connection.transaction(async session => {
        signal?.throwIfAborted();
        if (!await lockOwnedHousehold(owner.householdId, owner.userId, session)) {
          return { status: 'household-missing' } as const;
        }
        const filter = {
          ...scope, _id: { $in: keys }, scanStatus: 'clean' as const,
          state: 'staged' as const, dueAt: { $gt: new Date() }
        };
        const files = await StorageObjectModel.find(filter).session(session).lean();
        if (files.length !== parts.length || files.reduce((sum, f) => sum + f.size, 0) > requestLimit) {
          throw new Error('Invalid or unavailable attachments.');
        }
        const attachments: SourceAttachment[] = parts.map(part => {
          const file = files.find(f => f._id === part.key)!;
          return {
            _id: new Types.ObjectId(), storageKey: file._id, displayName: part.displayName,
            contentType: part.contentType, provider: file.provider, version: file.version ?? undefined,
            size: file.size, sha256: file.sha256, uploadStatus: 'stored', scanStatus: 'clean'
          };
        });
        const source = new SourceModel({
          householdId: owner.householdId, createdByUserId: owner.userId,
          kind: context.kind, title: context.title, ...(context.kind === 'file' ? {} : { text: context.text }),
          submissionApprovedAt: new Date(), attachments,
          dedupeKey: attachmentDedupe(context, files.map(file => file.sha256))
        });
        await source.save({ session });
        const updated = await StorageObjectModel.updateMany(filter, {
          $set: { state: 'attached', sourceId: source._id }, $unset: { dueAt: 1 }
        }, { session });
        if (updated.modifiedCount !== parts.length) throw new Error('Upload cancelled.');
        signal?.throwIfAborted();
        return { status: 'created', id: source.id } as const;
      });
    } catch (error) {
      if (!isSourceDuplicate(error)) throw error;
      await this.discard(owner, keys);
      return { status: 'duplicate' } as const;
    }
  }
}
