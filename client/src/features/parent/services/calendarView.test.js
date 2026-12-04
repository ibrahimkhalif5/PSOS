import { describe, expect, it } from 'vitest'
import {
  eventOccursOnDate,
  eventOccursWithinRange,
  CALENDAR_VIEWS,
  formatCalendarHeading,
  getDateKey,
  getEventsForDate,
  getMonthGridDates,
  getTimedEventLayouts,
  getVisibleDates,
  moveCalendarDate,
} from './calendarView'

const event = {
  id: 'event-1',
  summary: 'School meeting',
  start: { dateTime: '2026-06-10T10:30:00-04:00' },
  end: { dateTime: '2026-06-10T11:30:00-04:00' },
}

describe('calendar navigation and rendering data', () => {
  it('creates a single day, a Sunday-first week, a six-week month grid, and all year months', () => {
    const selected = new Date(2026, 5, 10)
    expect(CALENDAR_VIEWS).toEqual(['day', 'week', 'month', 'year'])
    expect(getVisibleDates(selected, 'day')).toHaveLength(1)
    expect(getVisibleDates(selected, 'week').map(getDateKey)).toEqual([
      '2026-06-07', '2026-06-08', '2026-06-09', '2026-06-10', '2026-06-11', '2026-06-12', '2026-06-13',
    ])
    expect(getMonthGridDates(2026, 5)).toHaveLength(42)
    expect(getVisibleDates(selected, 'year').map((date) => date.getMonth())).toEqual(Array.from({ length: 12 }, (_, index) => index))
  })

  it('moves dates by the selected view and handles month-end navigation without skipping months', () => {
    expect(getDateKey(moveCalendarDate(new Date(2026, 0, 31), 'month', 1))).toBe('2026-02-28')
    expect(getDateKey(moveCalendarDate(new Date(2026, 5, 10), 'week', 1))).toBe('2026-06-17')
    expect(getDateKey(moveCalendarDate(new Date(2026, 5, 10), 'day', -1))).toBe('2026-06-09')
    expect(getDateKey(moveCalendarDate(new Date(2026, 5, 10), 'year', 1))).toBe('2027-06-10')
  })

  it('formats view headings for day, week, month, and year', () => {
    const date = new Date(2026, 5, 10)
    expect(formatCalendarHeading(date, 'day')).toContain('June')
    expect(formatCalendarHeading(date, 'week')).toContain('Jun 7–13, 2026')
    expect(formatCalendarHeading(date, 'month')).toContain('June 2026')
    expect(formatCalendarHeading(date, 'year')).toBe('2026')
  })

  it('assigns events to dates and calculates their time-grid position and duration', () => {
    const date = new Date(2026, 5, 10)
    expect(eventOccursOnDate(event, date)).toBe(true)
    expect(getEventsForDate([event], date)).toEqual([event])
    expect(getTimedEventLayouts([event], date)).toEqual([
      expect.objectContaining({ event, startMinute: 630, endMinute: 690, column: 0, columns: 1 }),
    ])
    expect(getTimedEventLayouts([event], new Date(2026, 5, 11))).toEqual([])
  })

  it('detects an event within a displayed year range', () => {
    expect(eventOccursWithinRange(event, new Date(2026, 0, 1), new Date(2027, 0, 1))).toBe(true)
    expect(eventOccursWithinRange(event, new Date(2027, 0, 1), new Date(2028, 0, 1))).toBe(false)
  })

  it('positions overlapping events in separate columns and clips events across midnight', () => {
    const overlapping = {
      ...event,
      id: 'event-2',
      start: { dateTime: '2026-06-10T11:00:00-04:00' },
      end: { dateTime: '2026-06-10T12:00:00-04:00' },
    }
    const overlapLayout = getTimedEventLayouts([event, overlapping], new Date(2026, 5, 10))
    expect(overlapLayout).toHaveLength(2)
    expect(overlapLayout.map((item) => item.columns)).toEqual([2, 2])
    expect(overlapLayout[0].column).not.toBe(overlapLayout[1].column)

    const overnight = {
      ...event,
      start: { dateTime: '2026-06-10T23:30:00-04:00' },
      end: { dateTime: '2026-06-11T00:30:00-04:00' },
    }
    expect(getTimedEventLayouts([overnight], new Date(2026, 5, 10))[0].endMinute).toBe(1440)
    expect(getTimedEventLayouts([overnight], new Date(2026, 5, 11))[0].startMinute).toBe(0)
  })
})
