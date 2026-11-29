import { model, Schema, Types } from 'mongoose';

export const SUMMARY_FREQUENCIES = ['daily', 'weekly'] as const;
export const SUMMARY_WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
] as const;

export type SummaryFrequency = (typeof SUMMARY_FREQUENCIES)[number];
export type SummaryWeekday = (typeof SUMMARY_WEEKDAYS)[number];

export interface SummaryPreferences {
  user: Types.ObjectId;
  frequency: SummaryFrequency;
  deliveryTime: string;
  timeZone: string;
  weeklyDay: SummaryWeekday | null;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export const summaryPreferencesSchema = new Schema<SummaryPreferences>(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true
    },
    frequency: {
      type: String,
      enum: SUMMARY_FREQUENCIES,
      required: true,
      default: 'weekly'
    },
    deliveryTime: {
      type: String,
      required: true,
      default: '18:00',
      match: /^(?:[01]\d|2[0-3]):[0-5]\d$/
    },
    timeZone: {
      type: String,
      required: true,
      default: 'America/Toronto',
      maxlength: 64
    },
    weeklyDay: {
      type: String,
      enum: [...SUMMARY_WEEKDAYS, null],
      default: 'monday'
    },
    enabled: {
      type: Boolean,
      required: true,
      default: false
    }
  },
  { timestamps: true }
);

summaryPreferencesSchema.index(
  { user: 1 },
  { unique: true, name: 'summary_preferences_user_unique' }
);

export const SummaryPreferencesModel = model<SummaryPreferences>(
  'SummaryPreferences',
  summaryPreferencesSchema
);
