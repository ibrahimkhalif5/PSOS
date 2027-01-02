// Week list for phones
import { useState } from 'react'
import { CalendarDayEvents } from './CalendarDayEvents'
import { getDateKey, getEventsForDate, isSameDay } from '../services/calendarView'

function fullDate(date) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)
}

export function CalendarWeekList({
  dates,
  events,
  overlapKeys,
  onEventClick,
  onCreateEvent,
}) {
  // Start from today
  const [startIndex, setStartIndex] = useState(() =>
    Math.max(
      0,
      dates.findIndex((date) => isSameDay(date, new Date())),
    ),
  )

  return (
    <div className="calendar-list">
      {/* Days of the week */}
      <div className="calendar-list-days">
        {dates.map((date, index) => {
          const hasEvents = getEventsForDate(events, date).length > 0
          return (
            <button
              type="button"
              key={getDateKey(date)}
              className={isSameDay(date, new Date()) ? 'is-today' : ''}
              aria-pressed={index === startIndex}
              aria-label={`Show from ${fullDate(date)}${hasEvents ? ', has events' : ''}`}
              onClick={() => setStartIndex(index)}
            >
              <span>
                {new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(date)}
              </span>
              <b>{date.getDate()}</b>
              <i className={hasEvents ? 'has-events' : ''} />
            </button>
          )
        })}
      </div>

      {/* Events by day */}
      {dates.slice(startIndex).map((date) => (
        <CalendarDayEvents
          key={getDateKey(date)}
          date={date}
          events={events}
          overlapKeys={overlapKeys}
          onEventClick={onEventClick}
          onCreateEvent={onCreateEvent}
        />
      ))}
    </div>
  )
}
