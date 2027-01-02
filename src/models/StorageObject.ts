import { model, Schema } from 'mongoose';
import { checksumPattern, fileLimit, identifierPattern } from '../storage/fileStorage.js';

// Each reservation becomes its own durable cleanup job. No TTL or automatic source retention.
const storageObjectSchema = new Schema({
  _id: { type: String, required: true, match: identifierPattern },
  claim: { type: String, required: true, immutable: true, match: identifierPattern },
  householdId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  userId: { type: Schema.Types.ObjectId, required: true, immutable: true },
  location: { type: String, required: true, immutable: true, match: checksumPattern },
  provider: { type: String, enum: ['local', 's3'], required: true, immutable: true },
  version: String,
  size: { type: Number, required: true, min: 1, max: fileLimit, immutable: true },
  sha256: { type: String, required: true, match: checksumPattern, immutable: true },
  state: { type: String, required: true, enum: ['pending', 'staged', 'attached', 'cleanup', 'failed'] },
  scanStatus: { type: String, required: true, enum: ['pending', 'clean', 'rejected', 'error'], default: 'pending' },
  sourceId: Schema.Types.ObjectId,
  dueAt: Date,
  attempts: { type: Number, default: 0, required: true },
  lease: String
}, { timestamps: true });
storageObjectSchema.index({ householdId: 1, state: 1 });
storageObjectSchema.index({ location: 1, state: 1, dueAt: 1 });
export const StorageObjectModel = model('StorageObject', storageObjectSchema);
