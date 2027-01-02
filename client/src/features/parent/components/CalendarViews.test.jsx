import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CalendarFilters, CalendarOverlapNotice, CalendarToolbar } from './CalendarToolbar'
import { CalendarSmallMonth } from './CalendarSmallMonth'
import { CalendarWeekList } from './CalendarWeekList'
import { findOverlaps, getEventKey, getFirstHour, getWeekDates } from '../services/calendarView'

const week = getWeekDates(new Date(2030, 0, 9))
const early = new Date(2029, 0, 1)

// Wednesday January 9, 2030
function makeEvent(id, from, to, extra = {}) {
  return {
    id,
    summary: id,
    connectionId: 'one',
    calendarId: 'family',
    start: { dateTime: new Date(2030, 0, 9, from).toISOString() },
    end: { dateTime: new Date(2030, 0, 9, to).toISOString() },
    ...extra,
  }
}

describe('events at the same time', () => {
  it('finds two events that overlap', () => {
    const events = [makeEvent('Soccer', 10, 12), makeEvent('Dentist', 11, 13)]
    const result = findOverlaps(events, week, early)
    expect([...result.keys]).toEqual(events.map(getEventKey))
    expect(result.days).toEqual([new Date(2030, 0, 9)])
  })

  it('ignores back-to-back, past and all-day events', () => {
    const backToBack = [makeEvent('A', 10, 11), makeEvent('B', 11, 12)]
    expect(findOverlaps(backToBack, week, early).days).toEqual([])

    const past = [makeEvent('A', 10, 12), makeEvent('B', 11, 12)]
    expect(findOverlaps(past, week, new Date(2030, 0, 10)).days).toEqual([])

    const allDay = makeEvent('C', 0, 1, {
      start: { date: '2030-01-09' },
      end: { date: '2030-01-10' },
    })
    expect(findOverlaps([allDay, makeEvent('A', 10, 12)], week, early).days).toEqual([])
  })

  it('ignores the same event saved in two calendars', () => {
    const event = makeEvent('Soccer', 10, 12)
    const copy = { ...event, id: 'copy', calendarId: 'school' }
    expect(findOverlaps([event, copy], week, early).days).toEqual([])
  })

  it('names the days', () => {
    const markup = renderToStaticMarkup(
      createElement(CalendarOverlapNotice, { days: [week[3]] }),
    )
    expect(markup).toContain('Events at the same time on')
  })
})

describe('first hour of the day', () => {
  it('opens at 8, or a little earlier for early events', () => {
    expect(getFirstHour([], week)).toBe(8)
    expect(getFirstHour([makeEvent('Late', 15, 16)], week)).toBe(8)
    expect(getFirstHour([makeEvent('Early', 7, 8)], week)).toBe(7)
    expect(getFirstHour([makeEvent('Night', 1, 2)], week)).toBe(6)
  })
})

describe('calendar controls', () => {
  it('shows every view as a button', () => {
    const markup = renderToStaticMarkup(
      createElement(CalendarToolbar, { heading: 'Week', view: 'week' }),
    )
    for (const view of ['Day', 'Week', 'Month', 'Year']) expect(markup).toContain(`>${view}<`)
    expect(markup).toContain('Add event')
  })

  it('shows calendar buttons only when there is a choice', () => {
    const calendars = [
      { key: 'a', label: 'Family', colorIndex: 0 },
      { key: 'b', label: 'School', colorIndex: 1 },
    ]
    const render = (list) =>
      renderToStaticMarkup(
        createElement(CalendarFilters, { calendars: list, hiddenKeys: ['b'] }),
      )
    expect(render(calendars.slice(0, 1))).toBe('')
    expect(render(calendars)).toContain('aria-pressed="false"')
  })

  it('lists the events of the week', () => {
    const markup = renderToStaticMarkup(
      createElement(CalendarWeekList, {
        dates: week,
        events: [makeEvent('Soccer', 10, 12)],
        overlapKeys: new Set(),
      }),
    )
    expect(markup).toContain('Soccer')
    expect(markup).toContain('No events')
  })

  it('shows the whole month and the events of the chosen day', () => {
    const markup = renderToStaticMarkup(
      createElement(CalendarSmallMonth, {
        date: week[3],
        events: [makeEvent('Soccer', 10, 12), makeEvent('Dentist', 13, 14)],
      }),
    )
    expect(markup.match(/aria-pressed="/g)).toHaveLength(42)
    expect(markup).toContain(', 2 events"')
    expect(markup).toContain('Soccer')
  })
})
