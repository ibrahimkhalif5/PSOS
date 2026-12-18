import { model, Schema, Types } from 'mongoose';

export type CalendarConnectionStatus = 'connected' | 'reconnect_required';

export interface CalendarConnection {
  user: Types.ObjectId;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  accessTokenExpiresAt: Date | null;
  grantedScopes: string[];
  selectedCalendarIds: string[];
  status: CalendarConnectionStatus;
  createdAt: Date;
  updatedAt: Date;
}

function omitCredentials(_document: unknown, serialized: Record<string, unknown>) {
  delete serialized.encryptedAccessToken;
  delete serialized.encryptedRefreshToken;
  delete serialized.__v;
  return serialized;
}

export const calendarConnectionSchema = new Schema<CalendarConnection>(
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
    grantedScopes: {
      type: [String],
      default: []
    },
    selectedCalendarIds: {
      type: [String],
      default: []
    },
    status: {
      type: String,
      enum: ['connected', 'reconnect_required'],
      required: true,
      default: 'connected'
    }
  },
  {
    timestamps: true,
    toJSON: { transform: omitCredentials },
    toObject: { transform: omitCredentials }
  }
);

calendarConnectionSchema.index(
  { user: 1, email: 1 },
  { unique: true, name: 'calendar_connection_user_email_unique' }
);

export const CalendarConnectionModel = model<CalendarConnection>(
  'CalendarConnection',
  calendarConnectionSchema
);
