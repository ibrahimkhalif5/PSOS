// Day and week view
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CalendarEventButton } from './CalendarEventButton'
import {
  CALENDAR_DAY_END_HOUR,
  CALENDAR_HOUR_HEIGHT,
  getDateKey,
  getEventKey,
  getEventsForDate,
  getFirstHour,
  getTimedEventLayouts,
  isAllDayEvent,
  isSameDay,
} from '../services/calendarView'

const hourLabels = Array.from({ length: CALENDAR_DAY_END_HOUR }, (_, hour) => hour)

function formatDayHeader(date) {
  return {
    weekday: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date),
    day: new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(date),
  }
}

function formatHour(hour) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(
    new Date(2020, 0, 1, hour),
  )
}

// Tint today and weekends
function dayClass(date, now) {
  if (isSameDay(date, now)) return 'is-today'
  return date.getDay() % 6 === 0 ? 'is-weekend' : ''
}

// Time now, checked every 30 seconds
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export function CalendarTimeGrid({
  dates,
  events,
  overlapKeys,
  onEventClick,
  onSelectDate,
  onCreateEvent,
}) {
  const now = useNow()
  const scroller = useRef(null)
  const [firstHour] = useState(() => getFirstHour(events, dates))
  const nowTop = (now.getHours() + now.getMinutes() / 60) * CALENDAR_HOUR_HEIGHT
  const showsToday = dates.some((date) => isSameDay(date, now))

  // Start in the morning
  useLayoutEffect(() => {
    scroller.current.scrollTop = firstHour * CALENDAR_HOUR_HEIGHT - 14
  }, [firstHour])

  const columns = `58px repeat(${dates.length}, minmax(0, 1fr))`
  return (
    <div
      ref={scroller}
      className="family-calendar-time-scroll"
      aria-label={`${dates.length === 1 ? 'Day' : 'Week'} time grid`}
    >
      <div
        className={`family-calendar-time-view ${dates.length === 1 ? 'is-day-view' : 'is-week-view'}`}
        style={{ '--calendar-columns': columns }}
      >
        {/* Days stay on top */}
        <div className="calendar-sticky-head">
          <div className="family-calendar-date-head">
            <div className="family-calendar-timezone">
              {Intl.DateTimeFormat()
                .resolvedOptions()
                .timeZone?.split('/')
                .pop()
                .replaceAll('_', ' ') || 'Local time'}
            </div>
            {dates.map((date) => {
              const label = formatDayHeader(date)
              return (
                <button
                  type="button"
                  className={`family-calendar-date-heading ${isSameDay(date, now) ? 'is-today' : ''}`}
                  key={getDateKey(date)}
                  onClick={() => onSelectDate(date)}
                  aria-label={`Open ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)}`}
                >
                  <span>{label.weekday}</span>
                  <b>{label.day}</b>
                </button>
              )
            })}
          </div>
          <div className="family-calendar-allday-row">
            <span className="family-calendar-allday-label">All day</span>
            {dates.map((date) => {
              const allDayEvents = getEventsForDate(events, date).filter(isAllDayEvent)
              return (
                <div className="family-calendar-allday-cell" key={getDateKey(date)}>
                  {allDayEvents.slice(0, 2).map((event) => (
                    <CalendarEventButton
                      key={`${event.connectionId}:${event.calendarId}:${event.id}`}
                      event={event}
                      onClick={onEventClick}
                      compact
                    />
                  ))}
                  {allDayEvents.length > 2 && (
                    <small className="family-calendar-more">
                      +{allDayEvents.length - 2} more
                    </small>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {/* Hours */}
        <div className="family-calendar-timeline">
          <div className="family-calendar-hour-labels" aria-hidden="true">
            {hourLabels.map((hour) => (
              <span key={hour} style={{ top: `${hour * CALENDAR_HOUR_HEIGHT}px` }}>
                {formatHour(hour)}
              </span>
            ))}
            {showsToday && (
              <b className="calendar-now-time" style={{ top: `${nowTop}px` }}>
                {new Intl.DateTimeFormat(undefined, { timeStyle: 'short' }).format(now)}
              </b>
            )}
          </div>
          {dates.map((date) => {
            const timed = getTimedEventLayouts(events, date)
            return (
              <div
                className={`family-calendar-day-track ${dayClass(date, now)}`}
                key={getDateKey(date)}
              >
                {isSameDay(date, now) && (
                  <div className="calendar-now-line" style={{ top: `${nowTop}px` }} />
                )}
                {hourLabels.map((hour) => (
                  <button
                    key={`create-slot-${getDateKey(date)}-${hour}`}
                    type="button"
                    className="family-calendar-time-slot"
                    style={{
                      top: `${hour * CALENDAR_HOUR_HEIGHT}px`,
                      height: `${CALENDAR_HOUR_HEIGHT}px`,
                    }}
                    aria-label={`Create an event on ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)} around ${formatHour(hour)}`}
                    onClick={(clickEvent) => {
                      const bounds = clickEvent.currentTarget.getBoundingClientRect()
                      const offset = Math.max(0, clickEvent.clientY - bounds.top)
                      const quarterHour = Math.min(
                        45,
                        Math.floor(offset / (CALENDAR_HOUR_HEIGHT / 4)) * 15,
                      )
                      onCreateEvent(date, hour * 60 + quarterHour)
                    }}
                  />
                ))}
                {timed.map((segment) => (
                  <CalendarEventButton
                    key={`${segment.event.connectionId}:${segment.event.calendarId}:${segment.event.id}:${getDateKey(date)}`}
                    event={segment.event}
                    onClick={onEventClick}
                    className={`is-positioned ${dates.length > 1 && segment.columns > 1 ? 'is-slim' : ''}`}
                    shortTime={dates.length > 1}
                    overlaps={overlapKeys.has(getEventKey(segment.event))}
                    style={{
                      top: `${(segment.startMinute / 60) * CALENDAR_HOUR_HEIGHT}px`,
                      height: `${Math.max(22, ((segment.endMinute - segment.startMinute) / 60) * CALENDAR_HOUR_HEIGHT - 2)}px`,
                      left: `calc(${(segment.column / segment.columns) * 100}% + 2px)`,
                      width: `calc(${100 / segment.columns}% - 4px)`,
                    }}
                  />
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
