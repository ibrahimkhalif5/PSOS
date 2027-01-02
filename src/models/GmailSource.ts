import { Schema, type Types } from 'mongoose';

// References only. Absence of a provider attachment ID means data is inline in that MIME part.
export interface GmailPartReference {
  partId: string;
  attachmentId?: string;
}

export interface GmailProvenance {
  connectionId: Types.ObjectId;
  mailboxKey: string;
  messageId: string;
  threadId?: string;
  receivedAt: Date;
  matchedBy: 'sender' | 'label' | 'both';
  monitoringRevision: number;
  approvalRevision: number;
  availability: 'referenced' | 'unavailable';
  parts?: GmailPartReference[];
}

const partSchema = new Schema<GmailPartReference>({
  partId: { type: String, cast: false, required: true, match: /^[A-Za-z0-9_.-]{1,128}$/ },
  attachmentId: { type: String, cast: false, validate: (id: string) => !!id && /^[A-Za-z0-9_-]{1,2048}$/.test(id) }
}, { _id: false, versionKey: false, strict: 'throw' });

const providerId = /^[A-Za-z0-9_-]{1,256}$/;
export const gmailProvenanceSchema = new Schema<GmailProvenance>({
  connectionId: { type: Schema.Types.ObjectId, ref: 'GmailConnection', required: true },
  mailboxKey: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  messageId: { type: String, cast: false, required: true, match: providerId },
  threadId: { type: String, cast: false, validate: (id: string) => !!id && providerId.test(id) },
  receivedAt: { type: Date, required: true },
  matchedBy: { type: String, required: true, enum: ['sender', 'label', 'both'] },
  monitoringRevision: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
  approvalRevision: {
    type: Number, required: true, min: 1,
    validate(this: GmailProvenance, value: number) {
      return Number.isSafeInteger(value) && value <= this.monitoringRevision;
    }
  },
  availability: { type: String, required: true, enum: ['referenced', 'unavailable'] },
  parts: {
    type: [partSchema], default: undefined, castNonArrays: false,
    validate(parts: GmailPartReference[]) {
      if (!Array.isArray(parts) || parts.some(part => !part)) return false;
      const ids = parts.flatMap(part => part.attachmentId === undefined ? [] : [part.attachmentId]);
      return new Set(parts.map(part => part.partId)).size === parts.length && new Set(ids).size === ids.length;
    }
  }
}, { _id: false, versionKey: false, strict: 'throw' });
