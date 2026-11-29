import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { CalendarConnectionModel, calendarConnectionSchema } from './CalendarConnection.js';

describe('CalendarConnection model', () => {
  it('hides encrypted credentials from queries and JSON while keeping selected IDs', () => {
    expect(
      calendarConnectionSchema.path('encryptedAccessToken').options.select
    ).toBe(false);
    expect(
      calendarConnectionSchema.path('encryptedRefreshToken').options.select
    ).toBe(false);

    const connection = new CalendarConnectionModel({
      _id: new Types.ObjectId(),
      user: new Types.ObjectId(),
      email: 'parent@example.com',
      encryptedAccessToken: 'ciphertext-access',
      encryptedRefreshToken: 'ciphertext-refresh',
      selectedCalendarIds: ['primary'],
      status: 'connected'
    });

    expect(connection.toJSON()).toMatchObject({
      email: 'parent@example.com',
      selectedCalendarIds: ['primary']
    });
    expect(connection.toJSON()).not.toHaveProperty('encryptedAccessToken');
    expect(connection.toJSON()).not.toHaveProperty('encryptedRefreshToken');
  });

  it('enforces one connection for each Google account per ParentSOS user', () => {
    expect(calendarConnectionSchema.indexes()).toContainEqual([
      { user: 1, email: 1 },
      expect.objectContaining({ unique: true })
    ]);
  });
});
