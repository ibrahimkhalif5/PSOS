// Month view for phones
import { useState } from 'react'
import { CalendarDayEvents } from './CalendarDayEvents'
import {
  getDateKey,
  getEventColorIndex,
  getEventsForDate,
  getMonthGridDates,
  isSameDay,
} from '../services/calendarView'

function dayLabel(date, count) {
  const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)
  if (!count) return day
  return `${day}, ${count} ${count === 1 ? 'event' : 'events'}`
}

export function CalendarSmallMonth({ date, events, onEventClick, onCreateEvent }) {
  const [selectedDay, setSelectedDay] = useState(date)
  const dates = getMonthGridDates(date.getFullYear(), date.getMonth())

  return (
    <div className="calendar-list">
      {/* Day names */}
      <div className="calendar-month-names" aria-hidden="true">
        {dates.slice(0, 7).map((day) => (
          <span key={getDateKey(day)}>
            {new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(day)}
          </span>
        ))}
      </div>

      {/* Days with a dot for each calendar */}
      <div className="calendar-list-days is-month">
        {dates.map((day) => {
          const dayEvents = getEventsForDate(events, day)
          const colors = [...new Set(dayEvents.map(getEventColorIndex))].slice(0, 4)
          const classes = [
            isSameDay(day, new Date()) ? 'is-today' : '',
            day.getMonth() === date.getMonth() ? '' : 'is-other-month',
          ]
          return (
            <button
              type="button"
              key={getDateKey(day)}
              className={classes.join(' ')}
              aria-pressed={isSameDay(day, selectedDay)}
              aria-label={dayLabel(day, dayEvents.length)}
              onClick={() => setSelectedDay(day)}
            >
              <b>{day.getDate()}</b>
              <span className="calendar-month-dots">
                {colors.map((color) => (
                  <i key={color} className={`color-${color}`} />
                ))}
              </span>
            </button>
          )
        })}
      </div>

      {/* Events of the chosen day */}
      <CalendarDayEvents
        date={selectedDay}
        events={events}
        onEventClick={onEventClick}
        onCreateEvent={onCreateEvent}
      />
    </div>
  )
}
