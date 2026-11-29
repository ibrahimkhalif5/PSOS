import { Types } from 'mongoose';
import {
  SummaryPreferencesModel,
  type SummaryFrequency,
  type SummaryPreferences,
  type SummaryWeekday
} from '../models/SummaryPreferences.js';
import type { SummaryPreferencesInput } from '../validation/summaryPreferences.js';

export const DEFAULT_SUMMARY_PREFERENCES: Omit<SummaryPreferences, 'user' | 'createdAt' | 'updatedAt'> =
  {
    frequency: 'weekly',
    deliveryTime: '18:00',
    timeZone: 'America/Toronto',
    weeklyDay: 'monday',
    enabled: false
  };

export interface SummaryPreferencesView {
  preferences: Omit<SummaryPreferences, 'user' | 'createdAt' | 'updatedAt'>;
  nextSummaryAt: string | null;
  deliverySchedulingActive: false;
}

interface LocalDateTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const weekdayIndexes: Record<SummaryWeekday, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6
};

function numericParts(
  formatter: Intl.DateTimeFormat,
  timestamp: number
): LocalDateTime {
  const parts = formatter.formatToParts(new Date(timestamp));
  const values = new Map(
    parts.map((part) => [part.type, Number(part.value)])
  );
  return {
    year: values.get('year')!,
    month: values.get('month')!,
    day: values.get('day')!,
    hour: values.get('hour')! % 24,
    minute: values.get('minute')!
  };
}

function wallTimeAsUtc(value: LocalDateTime): number {
  return Date.UTC(
    value.year,
    value.month - 1,
    value.day,
    value.hour,
    value.minute
  );
}

function getOffsetAt(
  formatter: Intl.DateTimeFormat,
  timestamp: number
): number {
  const minute = Math.floor(timestamp / 60_000) * 60_000;
  return wallTimeAsUtc(numericParts(formatter, minute)) - minute;
}

function sameLocalMinute(left: LocalDateTime, right: LocalDateTime): boolean {
  return (
    left.year === right.year &&
    left.month === right.month &&
    left.day === right.day &&
    left.hour === right.hour &&
    left.minute === right.minute
  );
}

function resolveLocalDeliveryTime(
  date: Pick<LocalDateTime, 'year' | 'month' | 'day'>,
  hour: number,
  minute: number,
  formatter: Intl.DateTimeFormat
): number | null {
  const requestedWallTime = Date.UTC(
    date.year,
    date.month - 1,
    date.day,
    hour,
    minute
  );
  const possibleOffsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 3) {
    possibleOffsets.add(
      getOffsetAt(formatter, requestedWallTime + hours * 60 * 60 * 1_000)
    );
  }

  for (let shiftMinutes = 0; shiftMinutes <= 180; shiftMinutes += 1) {
    const shiftedWallTime = requestedWallTime + shiftMinutes * 60_000;
    const desiredLocalTime = {
      ...date,
      hour: new Date(shiftedWallTime).getUTCHours(),
      minute: new Date(shiftedWallTime).getUTCMinutes()
    };
    const matchingInstants: number[] = [];

    for (const offset of possibleOffsets) {
      const candidate = shiftedWallTime - offset;
      if (
        sameLocalMinute(numericParts(formatter, candidate), desiredLocalTime)
      ) {
        matchingInstants.push(candidate);
      }
    }

    if (matchingInstants.length > 0) {
      return Math.min(...matchingInstants);
    }
  }

  return null;
}

export function getNextSummaryAt(
  preferences: Pick<
    SummaryPreferences,
    'frequency' | 'deliveryTime' | 'timeZone' | 'weeklyDay' | 'enabled'
  >,
  now: Date
): Date | null {
  if (!preferences.enabled) return null;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: preferences.timeZone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  });
  const localNow = numericParts(formatter, now.getTime());
  const [hour, minute] = preferences.deliveryTime.split(':').map(Number);
  const dayCount = preferences.frequency === 'daily' ? 8 : 15;

  for (let dayOffset = 0; dayOffset < dayCount; dayOffset += 1) {
    const date = new Date(
      Date.UTC(localNow.year, localNow.month - 1, localNow.day + dayOffset)
    );
    if (
      preferences.frequency === 'weekly' &&
      date.getUTCDay() !== weekdayIndexes[preferences.weeklyDay ?? 'monday']
    ) {
      continue;
    }

    const candidate = resolveLocalDeliveryTime(
      {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate()
      },
      hour,
      minute,
      formatter
    );
    if (candidate !== null && candidate > now.getTime()) {
      return new Date(candidate);
    }
  }

  return null;
}

function toPreferencesView(
  preferences: Pick<
    SummaryPreferences,
    'frequency' | 'deliveryTime' | 'timeZone' | 'weeklyDay' | 'enabled'
  >,
  now: Date
): SummaryPreferencesView {
  const nextSummaryAt = getNextSummaryAt(preferences, now);
  return {
    preferences: {
      frequency: preferences.frequency as SummaryFrequency,
      deliveryTime: preferences.deliveryTime,
      timeZone: preferences.timeZone,
      weeklyDay: preferences.weeklyDay as SummaryWeekday | null,
      enabled: preferences.enabled
    },
    nextSummaryAt: nextSummaryAt?.toISOString() ?? null,
    deliverySchedulingActive: false
  };
}

export async function getSummaryPreferences(
  userId: string,
  now = new Date()
): Promise<SummaryPreferencesView> {
  const saved = await SummaryPreferencesModel.findOne({
    user: new Types.ObjectId(userId)
  })
    .lean()
    .exec();
  return toPreferencesView(saved ?? DEFAULT_SUMMARY_PREFERENCES, now);
}

export async function updateSummaryPreferences(
  userId: string,
  input: SummaryPreferencesInput,
  now = new Date()
): Promise<SummaryPreferencesView> {
  const saved = await SummaryPreferencesModel.findOneAndUpdate(
    { user: new Types.ObjectId(userId) },
    {
      $set: input,
      $setOnInsert: { user: new Types.ObjectId(userId) }
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  )
    .lean()
    .exec();

  if (!saved) throw new Error('Summary preferences were not saved.');
  return toPreferencesView(saved, now);
}
