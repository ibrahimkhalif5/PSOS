import { describe, expect, it } from 'vitest'
import { describeDuration, getEndOptions, getStartOptions, moveStart, needsEndDate } from './eventTimes'

describe('Event date and time choices', () => {
  it('keeps the event length when the start moves, also past midnight', () => {
    const values = { title: 'Walmart', start: '2026-12-31T13:00', end: '2026-12-31T14:00' }
    expect(moveStart(values, '2026-12-31T18:00')).toEqual({ title: 'Walmart', start: '2026-12-31T18:00', end: '2026-12-31T19:00' })
    expect(moveStart(values, '2026-12-31T23:30').end).toBe('2027-01-01T00:30')
    expect(moveStart(values, 'T18:00')).toBe(values)
  })

  it('offers quarter hours and keeps an unusual saved time', () => {
    expect(getStartOptions('2026-12-31T18:00')).toHaveLength(96)
    const options = getStartOptions('2026-12-31T18:01').map(({ value }) => value)
    expect(options.slice(72, 75)).toEqual(['2026-12-31T18:00', '2026-12-31T18:01', '2026-12-31T18:15'])
  })

  it('only offers end times after the start, with the length', () => {
    const options = getEndOptions('2026-12-31T23:00', '2027-01-01T00:00')
    expect(options.every(({ value }) => value > '2026-12-31T23:00')).toBe(true)
    expect(options[0].label).toContain('(15 min)')
    expect(options[3].label).toContain('(1 hr, next day)')
    expect(getEndOptions('2026-12-31T23:00', '2026-12-31T23:30', true).map(({ value }) => value)).toEqual(['2026-12-31T23:15', '2026-12-31T23:30', '2026-12-31T23:45'])
  })

  it('asks for an end date only when an event is a day or longer', () => {
    expect(needsEndDate('2026-12-31T18:00', '2027-01-01T01:00')).toBe(false)
    expect(needsEndDate('2026-12-31T18:00', '2027-01-02T18:00')).toBe(true)
    expect(describeDuration(90)).toBe('1 hr 30 min')
  })
})
