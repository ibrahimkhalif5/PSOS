import { model, Schema, Types } from 'mongoose';

export type GmailConnectionStatus = 'connected' | 'reconnect_required';

export interface GmailConnection {
  user: Types.ObjectId;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  accessTokenExpiresAt: Date | null;
  status: GmailConnectionStatus;
  senderEmails?: string[];
  labelIds?: string[];
  createdAt: Date;
  updatedAt: Date;
}

function omitCredentials(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.encryptedAccessToken;
  delete serialized.encryptedRefreshToken;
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
    senderEmails: { type: [String], default: [] },
    labelIds: { type: [String], default: [] }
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

export const GmailConnectionModel = model<GmailConnection>(
  'GmailConnection',
  gmailConnectionSchema
);
