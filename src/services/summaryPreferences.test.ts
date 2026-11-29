import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';

const { findOneMock, findOneAndUpdateMock } = vi.hoisted(() => ({
  findOneMock: vi.fn(),
  findOneAndUpdateMock: vi.fn()
}));

vi.mock('../models/SummaryPreferences.js', async () => {
  const actual =
    await vi.importActual<typeof import('../models/SummaryPreferences.js')>(
      '../models/SummaryPreferences.js'
    );
  return {
    ...actual,
    SummaryPreferencesModel: {
      findOne: findOneMock,
      findOneAndUpdate: findOneAndUpdateMock
    }
  };
});

import {
  DEFAULT_SUMMARY_PREFERENCES,
  getNextSummaryAt,
  getSummaryPreferences,
  updateSummaryPreferences
} from './summaryPreferences.js';

const userA = '65f1a4b2c3d4e5f678901234';
const userB = '65f1a4b2c3d4e5f678901235';

function queryResult(value: unknown) {
  const exec = vi.fn().mockResolvedValue(value);
  const lean = vi.fn().mockReturnValue({ exec });
  return { lean, exec };
}

function savedPreferences(
  userId: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    user: new Types.ObjectId(userId),
    frequency: 'weekly',
    deliveryTime: '18:00',
    timeZone: 'America/Toronto',
    weeklyDay: 'monday',
    enabled: false,
    ...overrides
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('summary preference storage and schedule preview', () => {
  it('returns documented defaults without persisting a document', async () => {
    findOneMock.mockReturnValue(queryResult(null));
    const result = await getSummaryPreferences(
      userA,
      new Date('2026-01-15T12:00:00.000Z')
    );

    expect(findOneMock).toHaveBeenCalledWith({
      user: new Types.ObjectId(userA)
    });
    expect(result.preferences).toEqual(DEFAULT_SUMMARY_PREFERENCES);
    expect(result.nextSummaryAt).toBeNull();
    expect(result.deliverySchedulingActive).toBe(false);
  });

  it('reads each adult’s preferences using only that session user ID', async () => {
    findOneMock.mockImplementation(({ user }: { user: Types.ObjectId }) =>
      queryResult(
        user.toString() === userA
          ? savedPreferences(userA, {
              frequency: 'daily',
              deliveryTime: '08:00',
              enabled: true
            })
          : savedPreferences(userB, {
              weeklyDay: 'sunday',
              enabled: true
            })
      )
    );

    const primary = await getSummaryPreferences(
      userA,
      new Date('2026-01-15T12:00:00.000Z')
    );
    const coParent = await getSummaryPreferences(
      userB,
      new Date('2026-01-15T12:00:00.000Z')
    );

    expect(findOneMock).toHaveBeenNthCalledWith(1, {
      user: new Types.ObjectId(userA)
    });
    expect(findOneMock).toHaveBeenNthCalledWith(2, {
      user: new Types.ObjectId(userB)
    });
    expect(primary.preferences).toMatchObject({
      frequency: 'daily',
      deliveryTime: '08:00'
    });
    expect(coParent.preferences).toMatchObject({
      frequency: 'weekly',
      weeklyDay: 'sunday'
    });
  });

  it('upserts only the authenticated user’s settings and calculates a daily preview', async () => {
    const input = {
      frequency: 'daily' as const,
      deliveryTime: '08:00',
      timeZone: 'America/Toronto',
      weeklyDay: null,
      enabled: true
    };
    findOneAndUpdateMock.mockReturnValue(
      queryResult(savedPreferences(userA, input))
    );

    const result = await updateSummaryPreferences(userA, input, new Date('2026-01-15T12:00:00.000Z'));

    expect(findOneAndUpdateMock).toHaveBeenCalledWith(
      { user: new Types.ObjectId(userA) },
      {
        $set: input,
        $setOnInsert: { user: new Types.ObjectId(userA) }
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true
      }
    );
    expect(result.nextSummaryAt).toBe('2026-01-15T13:00:00.000Z');
    expect(result.deliverySchedulingActive).toBe(false);
  });

  it('calculates daily and weekly local times with daylight-saving transitions', () => {
    const daily = {
      frequency: 'daily' as const,
      deliveryTime: '08:00',
      timeZone: 'America/Toronto',
      weeklyDay: null,
      enabled: true
    };
    expect(
      getNextSummaryAt(daily, new Date('2026-01-15T14:00:00.000Z'))
    ).toEqual(new Date('2026-01-16T13:00:00.000Z'));

    const weekly = {
      frequency: 'weekly' as const,
      deliveryTime: '08:00',
      timeZone: 'America/Toronto',
      weeklyDay: 'sunday' as const,
      enabled: true
    };
    expect(
      getNextSummaryAt(weekly, new Date('2026-11-23T12:00:00.000Z'))
    ).toEqual(new Date('2026-11-29T13:00:00.000Z'));
  });

  it('advances a nonexistent spring-forward time to the first valid local minute', () => {
    expect(
      getNextSummaryAt(
        {
          frequency: 'daily',
          deliveryTime: '02:30',
          timeZone: 'America/Toronto',
          weeklyDay: null,
          enabled: true
        },
        new Date('2026-03-08T06:00:00.000Z')
      )
    ).toEqual(new Date('2026-03-08T07:00:00.000Z'));
  });

  it('does not show a second fall-back delivery after the first repeated time', () => {
    expect(
      getNextSummaryAt(
        {
          frequency: 'daily',
          deliveryTime: '01:30',
          timeZone: 'America/Toronto',
          weeklyDay: null,
          enabled: true
        },
        new Date('2026-11-01T06:00:00.000Z')
      )
    ).toEqual(new Date('2026-11-02T06:30:00.000Z'));
  });

  it('respects local calendar boundaries and returns no preview when paused', () => {
    expect(
      getNextSummaryAt(
        {
          frequency: 'daily',
          deliveryTime: '00:30',
          timeZone: 'America/Toronto',
          weeklyDay: null,
          enabled: true
        },
        new Date('2026-01-01T04:00:00.000Z')
      )
    ).toEqual(new Date('2026-01-01T05:30:00.000Z'));

    expect(
      getNextSummaryAt(
        {
          ...DEFAULT_SUMMARY_PREFERENCES,
          enabled: false
        },
        new Date('2026-01-01T00:00:00.000Z')
      )
    ).toBeNull();
  });
});
