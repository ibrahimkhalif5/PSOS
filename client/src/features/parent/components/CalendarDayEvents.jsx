// One day and its events
import { Plus } from 'lucide-react'
import { CalendarEventButton } from './CalendarEventButton'
import {
  getEventKey,
  getEventsForDate,
  isAllDayEvent,
  isSameDay,
} from '../services/calendarView'

function fullDate(date) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)
}

// "Today, Friday"
function dayTitle(date) {
  const today = new Date()
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)
  if (isSameDay(date, today)) return `Today, ${weekday}`
  if (isSameDay(date, tomorrow)) return `Tomorrow, ${weekday}`
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date)
}

export function CalendarDayEvents({
  date,
  events,
  overlapKeys,
  onEventClick,
  onCreateEvent,
}) {
  const dayEvents = getEventsForDate(events, date).sort(
    (left, right) => Number(isAllDayEvent(right)) - Number(isAllDayEvent(left)),
  )
  return (
    <section>
      <header>
        <h3>{dayTitle(date)}</h3>
        <button
          type="button"
          aria-label={`Add an event on ${fullDate(date)}`}
          onClick={() => onCreateEvent(date, 9 * 60)}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
      </header>
      {dayEvents.length === 0 && <p>No events</p>}
      {dayEvents.map((event) => (
        <CalendarEventButton
          key={getEventKey(event)}
          event={event}
          onClick={onEventClick}
          className="is-row"
          overlaps={overlapKeys?.has(getEventKey(event))}
        />
      ))}
    </section>
  )
}
