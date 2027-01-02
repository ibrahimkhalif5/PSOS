import { describe, expect, it } from 'vitest'
import { describeNextEvent, getFamilyPeople, getNextEvent, getWeekDays } from './familyDashboard'

const now = new Date(2026, 11, 31, 9)
const timed = (id, day, hour) => ({ id, start: { dateTime: new Date(2026, 11, day, hour).toISOString() }, end: { dateTime: new Date(2026, 11, day, hour + 1).toISOString() } })

describe('family dashboard', () => {
  it('puts every event on its own day, across the end of the year', () => {
    const days = getWeekDays([timed('a', 31, 15), timed('b', 33, 10), { id: 'c', start: { date: '2027-01-01' }, end: { date: '2027-01-02' } }], now)
    expect(days).toHaveLength(7)
    expect(days.map((day) => day.events.map((event) => event.id))).toEqual([['a'], ['c'], ['b'], [], [], [], []])
  })

  it('shows the next thing that has not finished yet', () => {
    expect(getNextEvent([timed('past', 31, 7), timed('next', 31, 15)], now).id).toBe('next')
    expect(getNextEvent([], now)).toBeNull()
    expect(describeNextEvent(timed('a', 32, 10), now)).toMatch(/^Tomorrow, 10:00/)
  })

  it('lists a co-parent only while they are in the household', () => {
    const people = (membershipStatus) => getFamilyPeople({ household: { id: 'h', role: 'owner', coParent: { membershipStatus } } }, { displayName: 'Sam' }).map(({ id }) => id)
    expect(people('accepted')).toEqual(['you', 'coparent'])
    expect(people('removed')).toEqual(['you'])
  })
})
