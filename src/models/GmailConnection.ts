import { model, Schema, Types } from 'mongoose';

export type GmailConnectionStatus = 'connected' | 'reconnect_required';

export interface GmailScope {
  senderEmails: string[];
  labelIds: string[];
  blockedSenderEmails: string[];
  blockedLabelIds: string[];
}

export interface GmailMonitoringApproval extends GmailScope {
  approvedAt: Date;
  approvedBy: Types.ObjectId;
  householdId: Types.ObjectId;
  policyVersion: string;
  approvedRevision: number;
}

const scopeFields = {
  senderEmails: { type: [String], default: [] },
  labelIds: { type: [String], default: [] },
  blockedSenderEmails: { type: [String], default: [] },
  blockedLabelIds: { type: [String], default: [] }
};

const approvalSchema = new Schema<GmailMonitoringApproval>({
  ...scopeFields,
  approvedAt: { type: Date, required: true },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  householdId: { type: Schema.Types.ObjectId, ref: 'Household', required: true },
  policyVersion: { type: String, required: true },
  approvedRevision: { type: Number, required: true, min: 1 }
}, { _id: false });

export interface GmailCursor {
  from: Date;
  until: Date;
  backlog: boolean;
  revision: number;
  queryIndex: number;
  pageToken?: string;
}

export interface SyncCounts {
  eligible: number;
  registered: number;
  duplicates: number;
}

// A single optional checkpoint per connection. Approval time and revision live on the parent.
export interface GmailSyncState {
  lastSuccessfulAt?: Date;
  checkpointAt?: Date;
  historyId?: string;
  failureCount: number;
  nextRunAt?: Date;
  paused?: boolean;
  trigger?: 'manual' | 'automatic';
  lastFailure?: 'configuration' | 'rate_limited' | 'provider_unavailable' | 'timeout' | 'pagination_reset' | 'interrupted';
  retryAt?: Date;
  cursor?: GmailCursor;
  lease?: { id: string; expiresAt: Date };
  counts?: SyncCounts;
  hasMore?: boolean;
}

const embedded = { _id: false, versionKey: false, strict: 'throw' } as const;
const count = { type: Number, min: 0, required: true, validate: Number.isSafeInteger };
const syncStateSchema = new Schema<GmailSyncState>({
  cursor: new Schema({
    from: { type: Date, required: true }, until: { type: Date, required: true },
    backlog: { type: Boolean, required: true }, revision: count, queryIndex: count, pageToken: { type: String, maxlength: 2048 }
  }, embedded),
  lease: new Schema({
    id: { type: String, required: true }, expiresAt: { type: Date, required: true }
  }, embedded),
  counts: new Schema({ eligible: count, registered: count, duplicates: count }, embedded),
  hasMore: Boolean,
  lastSuccessfulAt: Date,
  checkpointAt: Date,
  historyId: {
    type: String, match: /^[0-9]{1,20}$/,
    set(value: unknown) {
      if (typeof value !== 'string') throw new Error('Gmail history IDs must be strings.');
      return value;
    }
  },
  failureCount: { type: Number, required: true, default: 0, min: 0, validate: Number.isSafeInteger },
  lastFailure: { type: String, enum: ['configuration', 'rate_limited', 'provider_unavailable', 'timeout', 'pagination_reset', 'interrupted'] },
  nextRunAt: Date,
  paused: Boolean,
  trigger: { type: String, enum: ['manual', 'automatic'] },
  retryAt: Date
}, { _id: false, versionKey: false, strict: 'throw' });

export interface GmailConnection extends Partial<GmailScope> {
  user: Types.ObjectId;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  accessTokenExpiresAt: Date | null;
  status: GmailConnectionStatus;
  reconnectReason?: 'authorization' | 'insufficient_permissions';
  monitoringRevision?: number;
  monitoringApproval?: GmailMonitoringApproval;
  syncState?: GmailSyncState;
  createdAt: Date;
  updatedAt: Date;
}

function omitCredentials(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.encryptedAccessToken;
  delete serialized.encryptedRefreshToken;
  delete serialized.monitoringApproval;
  delete serialized.syncState;
  delete serialized.__v;
  return serialized;
}

export const gmailConnectionSchema = new Schema<GmailConnection>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    encryptedAccessToken: {
      type: String,
      required: true,
      select: false
    },
    encryptedRefreshToken: {
      type: String,
      select: false
    },
    accessTokenExpiresAt: {
      type: Date,
      default: null
    },
    status: {
      type: String,
      enum: ['connected', 'reconnect_required'],
      required: true,
      default: 'connected'
    },
    reconnectReason: { type: String, enum: ['authorization', 'insufficient_permissions'] },
    ...scopeFields,
    monitoringRevision: { type: Number, default: 0, min: 0 },
    monitoringApproval: { type: approvalSchema, select: false },
    syncState: { type: syncStateSchema, select: false }
  },
  {
    timestamps: true,
    toJSON: { transform: omitCredentials },
    toObject: { transform: omitCredentials }
  }
);

gmailConnectionSchema.index(
  { email: 1 },
  { unique: true, name: 'gmail_connection_email_unique' }
);

// Ordered due work only. Existing approved connections without a schedule sort first.
gmailConnectionSchema.index({ 'syncState.nextRunAt': 1, _id: 1 }, {
  name: 'gmail_monitoring_due',
  partialFilterExpression: { status: 'connected', 'monitoringApproval.approvedAt': { $exists: true } }
});

export const GmailConnectionModel = model<GmailConnection>(
  'GmailConnection',
  gmailConnectionSchema
);
