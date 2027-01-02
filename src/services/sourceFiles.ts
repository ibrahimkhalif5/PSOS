import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { SourceModel, submissionKinds } from '../models/Source.js';
import { StorageObjectModel } from '../models/StorageObject.js';
import { HouseholdModel } from '../models/Household.js';
import { type FileStorageService } from '../storage/fileStorage.js';
import { UploadError, validateUpload, type UploadContext, type UploadFile } from '../validation/upload.js';
import { AttachmentLifecycle, type MalwareScanner } from './attachmentLifecycle.js';
import { getSource } from './sources.js';

type Owner = { householdId: string; userId: string };

export class SourceFiles {
  private readonly lifecycle: AttachmentLifecycle;
  private readonly requests = new Map<string, { until: number; count: number }>();
  private uploads = 0;
  private downloads = 0;

  constructor(private readonly storage: FileStorageService, private readonly scanner: MalwareScanner) {
    this.lifecycle = new AttachmentLifecycle(storage);
  }

  acquire(userId: string, kind: 'uploads' | 'downloads') {
    if (this[kind] >= (kind === 'uploads' ? 2 : 4)) throw new UploadError('UPLOAD_LIMIT');
    if (kind === 'uploads') {
      const now = Date.now();
      for (const [id, entry] of this.requests) if (entry.until <= now) this.requests.delete(id);
      const entry = this.requests.get(userId) ?? { until: now + 60_000, count: 0 };
      if (++entry.count > 10 || this.requests.size >= 10_000) throw new UploadError('UPLOAD_LIMIT');
      this.requests.set(userId, entry);
    }
    this[kind]++;
    return () => { this[kind]--; };
  }

  async submit(owner: Owner, context: UploadContext, files: UploadFile[], signal: AbortSignal) {
    const parts: { key: string; displayName: string; contentType: string }[] = [];
    for (const file of files) {
      signal.throwIfAborted();
      await validateUpload(file);
    }
    let committed = false;
    try {
      for (const { bytes, displayName, contentType } of files) {
        signal.throwIfAborted();
        const key = await this.lifecycle.stage(owner, {
          size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')
        }, Readable.from(bytes));
        parts.push({ key, displayName, contentType });
        signal.throwIfAborted();
        const verdict = await this.lifecycle.scan(owner, key, this.scanner);
        if (verdict === 'rejected') throw new UploadError('FILE_UNSAFE');
        if (verdict !== 'clean') throw new UploadError('SCANNER_UNAVAILABLE');
      }
      signal.throwIfAborted();
      const result = await this.lifecycle.finalize(owner, context, parts, signal);
      if (result.status !== 'created') return result;
      committed = true;
      const source = await getSource(owner.householdId, result.id);
      if (!source) return { status: 'household-missing' } as const;
      const { text: _text, ...summary } = source;
      return { status: 'created', source: summary } as const;
    } finally {
      // An ambiguous commit cannot enqueue attached objects. Stale reservations recover separately.
      if (!committed) await this.lifecycle.discard(owner, parts.map(part => part.key));
    }
  }

  async download(owner: Owner, id: string, attachmentId: string, signal: AbortSignal) {
    if (![id, attachmentId].every(value => /^[a-f\d]{24}$/i.test(value))) return null;
    const source = await SourceModel.findOne({
      _id: id, householdId: owner.householdId, createdByUserId: owner.userId, kind: { $in: submissionKinds }
    }).select('attachments').lean();
    const file = source?.attachments?.find(part => part._id.toString() === attachmentId);
    if (!file || file.uploadStatus !== 'stored' || file.scanStatus !== 'clean') return null;
    const filter = {
      _id: file.storageKey, sourceId: id, householdId: owner.householdId, userId: owner.userId,
      state: 'attached' as const, scanStatus: 'clean' as const, provider: this.storage.provider,
      location: this.storage.location, version: file.version ?? null, size: file.size, sha256: file.sha256
    };
    if (file.provider !== this.storage.provider) return null;
    const record = await StorageObjectModel.findOne(filter).lean();
    if (!record) return null;

    // Never emit an unverified prefix. Hold at most one bounded file per download slot.
    const input = await this.storage.read({ key: record._id, claim: record.claim,
      version: file.version, size: file.size, sha256: file.sha256 });
    const chunks: Buffer[] = [];
    let size = 0;
    const hash = createHash('sha256');
    for await (const chunk of input) {
      signal.throwIfAborted();
      if ((size += chunk.length) > file.size) throw new UploadError('STORAGE_UNAVAILABLE');
      hash.update(chunk);
      chunks.push(chunk);
    }
    if (size !== file.size || hash.digest('hex') !== file.sha256) throw new UploadError('STORAGE_UNAVAILABLE');
    if (!await HouseholdModel.exists({ _id: owner.householdId, ownerUserId: owner.userId }) ||
        !await StorageObjectModel.exists(filter)) return null;
    return { stream: Readable.from(chunks), displayName: file.displayName, contentType: file.contentType, size };
  }
}
