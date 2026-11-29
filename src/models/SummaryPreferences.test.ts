import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import {
  SummaryPreferencesModel,
  summaryPreferencesSchema
} from './SummaryPreferences.js';

describe('SummaryPreferences model', () => {
  it('uses conservative defaults and one preferences document per user', () => {
    const preferences = new SummaryPreferencesModel({
      user: new Types.ObjectId()
    });

    expect(preferences.frequency).toBe('weekly');
    expect(preferences.deliveryTime).toBe('18:00');
    expect(preferences.timeZone).toBe('America/Toronto');
    expect(preferences.weeklyDay).toBe('monday');
    expect(preferences.enabled).toBe(false);
    expect(summaryPreferencesSchema.indexes()).toContainEqual([
      { user: 1 },
      expect.objectContaining({
        unique: true,
        name: 'summary_preferences_user_unique'
      })
    ]);
  });
});
