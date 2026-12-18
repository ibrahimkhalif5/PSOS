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
      grantedScopes: ['https://www.googleapis.com/auth/calendar.events'],
      selectedCalendarIds: ['primary'],
      status: 'connected'
    });

    expect(connection.toJSON()).toMatchObject({
      email: 'parent@example.com',
      selectedCalendarIds: ['primary']
    });
    expect(connection.toJSON()).not.toHaveProperty('encryptedAccessToken');
    expect(connection.toJSON()).not.toHaveProperty('encryptedRefreshToken');
    expect(connection.toJSON()).toHaveProperty('grantedScopes', [
      'https://www.googleapis.com/auth/calendar.events'
    ]);
  });

  it('enforces one connection for each Google account per ParentSOS user', () => {
    expect(calendarConnectionSchema.indexes()).toContainEqual([
      { user: 1, email: 1 },
      expect.objectContaining({ unique: true })
    ]);
  });

  it('treats pre-existing connections as read-only until write consent is recorded', () => {
    const connection = new CalendarConnectionModel({
      user: new Types.ObjectId(),
      email: 'parent@example.com',
      encryptedAccessToken: 'ciphertext-access'
    });

    expect(connection.grantedScopes).toEqual([]);
  });
});
