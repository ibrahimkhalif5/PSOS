import { model, Schema, Types } from 'mongoose';
import { gmailProvenanceSchema, type GmailProvenance } from './GmailSource.js';
import { checksumPattern, fileLimit, identifierPattern, maxFiles } from '../storage/fileStorage.js';

export const manualSourceKinds = ['note', 'typed_document'] as const;
export const submissionKinds = [...manualSourceKinds, 'file'] as const;

// The immutable source binds this revocable grant to one user, household, message and connection.
const contentApprovalSchema = new Schema({
  approvedAt: { type: Date, required: true },
  revision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger }
}, { versionKey: false, strict: 'throw' });
export type ManualSourceKind = typeof manualSourceKinds[number];

export interface SourceAttachment {
  _id: Types.ObjectId;
  displayName: string;
  contentType: string;
  provider: 'local' | 's3';
  storageKey: string;
  version?: string;
  size: number;
  sha256: string;
  uploadStatus: 'stored';
  scanStatus: 'clean';
}

const attachmentSchema = new Schema<SourceAttachment>({
  displayName: { type: String, required: true, maxlength: 180,
    validate: (value: string) => !/[\\/:*?"<>|\p{C}]/u.test(value) && !/[. ]$/.test(value) && !!value.trim() },
  contentType: { type: String, required: true, match: /^[\w.+-]+\/[\w.+-]+$/ },
  provider: { type: String, required: true, enum: ['local', 's3'] },
  storageKey: { type: String, required: true, match: identifierPattern },
  version: { type: String, maxlength: 1024 },
  size: { type: Number, required: true, min: 1, max: fileLimit, validate: Number.isSafeInteger },
  sha256: { type: String, required: true, match: checksumPattern },
  uploadStatus: { type: String, required: true, enum: ['stored'] },
  scanStatus: { type: String, required: true, enum: ['clean'] }
});

export interface Source {
  householdId: Types.ObjectId;
  createdByUserId: Types.ObjectId;
  kind: ManualSourceKind | 'file' | 'gmail_email';
  title?: string;
  text?: string;
  attachments?: SourceAttachment[];
  submissionApprovedAt?: Date;
  gmail?: GmailProvenance;
  contentApproval?: { _id: Types.ObjectId; approvedAt: Date; revision: number };
  dedupeKey: string;
  processingStatus: 'not_started';
  createdAt: Date;
  updatedAt: Date;
}

function isSubmission(this: Source) { return this.kind !== 'gmail_email'; }
function isGmail(this: Source) { return this.kind === 'gmail_email'; }
function requiresText(this: Source) { return this.kind === 'note' || this.kind === 'typed_document'; }

export const sourceSchema = new Schema<Source>(
  {
    householdId: {
      type: Schema.Types.ObjectId, ref: 'Household', required: true, immutable: true
    },
    createdByUserId: {
      type: Schema.Types.ObjectId, ref: 'User', required: true, immutable: true
    },
    kind: { type: String, enum: [...submissionKinds, 'gmail_email'], required: true, immutable: true },
    title: { type: String, immutable: true, validate: isSubmission },
    text: { type: String, required: requiresText, validate: requiresText, immutable: true, select: false },
    attachments: {
      type: [attachmentSchema], default: undefined, select: false, immutable: true,
      required(this: Source) { return this.kind === 'file'; },
      validate(this: Source, items: SourceAttachment[]) {
        return isSubmission.call(this) && items.length > 0 && items.length <= maxFiles &&
          new Set(items.map(item => item.storageKey)).size === items.length;
      }
    },
    submissionApprovedAt: { type: Date, required: isSubmission, validate: isSubmission, immutable: true },
    gmail: { type: gmailProvenanceSchema, required: isGmail, validate: isGmail, immutable: true, select: false },
    contentApproval: { type: contentApprovalSchema, select: false },
    dedupeKey: {
      type: String, required: true, immutable: true, select: false,
      validate(this: Source, value: string) {
        return this.kind === 'gmail_email' ? /^gmail:v1:[a-f0-9]{64}$/.test(value) : !value.startsWith('gmail:');
      }
    },
    processingStatus: {
      type: String, enum: ['not_started'], required: true, default: 'not_started'
    }
  },
  { timestamps: true }
);

sourceSchema.index(
  { householdId: 1, dedupeKey: 1 },
  { unique: true, name: 'source_household_dedupe_unique' }
);
sourceSchema.index({ householdId: 1, createdAt: -1, _id: -1 });
sourceSchema.index({ 'attachments.storageKey': 1 }, { sparse: true, unique: true });

export const SourceModel = model<Source>('Source', sourceSchema);
