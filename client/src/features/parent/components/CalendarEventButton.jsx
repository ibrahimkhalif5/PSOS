import { formatEventTime, getEventColorIndex, parseEventDate } from '../services/calendarView'

function eventDateLabel(event) {
  const date = parseEventDate(event)
  return date ? new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date) : 'Date unavailable'
}

function eventSummary(event) {
  return event.summary?.trim() || 'Untitled event'
}

export function CalendarEventButton({ event, onClick, className = '', compact = false, style }) {
  const color = getEventColorIndex(event)
  return <button
    type="button"
    className={`family-calendar-event color-${color} ${compact ? 'is-compact' : ''} ${className}`}
    style={style}
    onClick={(clickEvent) => { clickEvent.stopPropagation(); onClick(event) }}
    aria-label={`${eventSummary(event)}, ${eventDateLabel(event)}, ${formatEventTime(event)}`}
    title={`${eventSummary(event)} · ${formatEventTime(event)}`}
  >
    <b>{eventSummary(event)}</b>
    {!compact && <small>{formatEventTime(event)}</small>}
  </button>
}
