// One calendar event
import {
  formatEventTime,
  getEventColorIndex,
  parseEventDate,
} from '../services/calendarView'

function eventDateLabel(event) {
  const date = parseEventDate(event)
  return date
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)
    : 'Date unavailable'
}

function eventSummary(event) {
  return event.summary?.trim() || 'Untitled event'
}

// Only the start time, for small boxes
function startTime(event) {
  const date = parseEventDate(event)
  return date
    ? new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(date)
    : formatEventTime(event)
}

export function CalendarEventButton({
  event,
  onClick,
  className = '',
  compact = false,
  overlaps = false,
  shortTime = false,
  style,
}) {
  const color = getEventColorIndex(event)
  return (
    <button
      type="button"
      className={`family-calendar-event color-${color} ${compact ? 'is-compact' : ''} ${overlaps ? 'has-overlap' : ''} ${className}`}
      style={style}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation()
        onClick(event)
      }}
      aria-label={`${eventSummary(event)}, ${eventDateLabel(event)}, ${formatEventTime(event)}${overlaps ? ', at the same time as another event' : ''}`}
      title={`${eventSummary(event)} · ${formatEventTime(event)}`}
    >
      <b>{eventSummary(event)}</b>
      {!compact && <small>{shortTime ? startTime(event) : formatEventTime(event)}</small>}
    </button>
  )
}
