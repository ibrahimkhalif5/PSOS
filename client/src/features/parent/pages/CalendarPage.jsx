import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Plus, RefreshCw, X } from 'lucide-react'
import { getCalendarEvents, getSelectedCalendarIds, listAvailableCalendars, listCalendarConnections } from '../services/calendarService'
import { CalendarEventButton } from '../components/CalendarEventButton'
import { showError } from '../../../components/ui/notifications/toastService'
import {
  CALENDAR_DAY_END_HOUR,
  CALENDAR_HOUR_HEIGHT,
  CALENDAR_VIEWS,
  eventOccursOnDate,
  eventOccursWithinRange,
  formatCalendarHeading,
  formatEventTime,
  getDateKey,
  getEventColorIndex,
  getEventsForDate,
  getMonthGridDates,
  getTimedEventLayouts,
  getVisibleDates,
  isAllDayEvent,
  moveCalendarDate,
  parseEventDate,
} from '../services/calendarView'

const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const hourLabels = Array.from({ length: CALENDAR_DAY_END_HOUR }, (_, hour) => hour)

function errorMessage(error) {
  if (error.status === 401) return 'Your session has expired. Sign in again to load calendar events.'
  if (error.status === 404) return 'A selected calendar or connection is no longer available. Review Connected Accounts.'
  if (error.status === 409) return 'A Calendar connection needs to be reconnected before its events can be loaded.'
  if (error.status === 502) return 'Google Calendar could not be reached. Try again shortly.'
  if (error.status === 503) return 'Google Calendar is unavailable right now. Please try again later.'
  return error.message || 'Calendar events could not be loaded.'
}

function isSameDay(left, right) {
  return getDateKey(left) === getDateKey(right)
}

function formatDayHeader(date) {
  return {
    weekday: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date),
    day: new Intl.DateTimeFormat(undefined, { day: 'numeric' }).format(date),
  }
}

function formatHour(hour) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(2020, 0, 1, hour))
}

function getEventRange(date, view) {
  let start
  let end
  if (view === 'day') {
    start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    end = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1)
  } else if (view === 'week') {
    const dates = getVisibleDates(date, view)
    start = new Date(dates[0].getFullYear(), dates[0].getMonth(), dates[0].getDate())
    const last = dates[dates.length - 1]
    end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  } else if (view === 'month') {
    const dates = getMonthGridDates(date.getFullYear(), date.getMonth())
    start = new Date(dates[0].getFullYear(), dates[0].getMonth(), dates[0].getDate())
    const last = dates[dates.length - 1]
    end = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1)
  } else {
    start = new Date(date.getFullYear(), 0, 1)
    end = new Date(date.getFullYear() + 1, 0, 1)
  }
  return { timeMin: start.toISOString(), timeMax: end.toISOString() }
}

function TimeGrid({ dates, events, onEventClick, onSelectDate }) {
  const columns = `58px repeat(${dates.length}, minmax(${dates.length === 1 ? '220px' : '105px'}, 1fr))`
  return <div className="family-calendar-time-scroll" aria-label={`${dates.length === 1 ? 'Day' : 'Week'} time grid`}>
    <div className={`family-calendar-time-view ${dates.length === 1 ? 'is-day-view' : 'is-week-view'}`} style={{ '--calendar-columns': columns }}>
      <div className="family-calendar-date-head">
        <div className="family-calendar-timezone">{Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time'}</div>
        {dates.map((date) => {
          const label = formatDayHeader(date)
          return <button type="button" className={`family-calendar-date-heading ${isSameDay(date, new Date()) ? 'is-today' : ''}`} key={getDateKey(date)} onClick={() => onSelectDate(date)} aria-label={`Open ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)}`}>
            <span>{label.weekday}</span><b>{label.day}</b>
          </button>
        })}
      </div>
      <div className="family-calendar-allday-row">
        <span className="family-calendar-allday-label">All day</span>
        {dates.map((date) => {
          const allDayEvents = getEventsForDate(events, date).filter(isAllDayEvent)
          return <div className="family-calendar-allday-cell" key={getDateKey(date)}>
            {allDayEvents.slice(0, 2).map((event) => <CalendarEventButton key={`${event.connectionId}:${event.calendarId}:${event.id}`} event={event} onClick={onEventClick} compact />)}
            {allDayEvents.length > 2 && <small className="family-calendar-more">+{allDayEvents.length - 2} more</small>}
          </div>
        })}
      </div>
      <div className="family-calendar-timeline">
        <div className="family-calendar-hour-labels" aria-hidden="true">
          {hourLabels.map((hour) => <span key={hour} style={{ top: `${hour * CALENDAR_HOUR_HEIGHT}px` }}>{formatHour(hour)}</span>)}
        </div>
        {dates.map((date) => {
          const timed = getTimedEventLayouts(events, date)
          return <div className="family-calendar-day-track" key={getDateKey(date)}>
            {timed.map((segment) => <CalendarEventButton
              key={`${segment.event.connectionId}:${segment.event.calendarId}:${segment.event.id}:${getDateKey(date)}`}
              event={segment.event}
              onClick={onEventClick}
              className="is-positioned"
              style={{
                top: `${(segment.startMinute / 60) * CALENDAR_HOUR_HEIGHT}px`,
                height: `${Math.max(22, ((segment.endMinute - segment.startMinute) / 60) * CALENDAR_HOUR_HEIGHT - 2)}px`,
                left: `calc(${(segment.column / segment.columns) * 100}% + 2px)`,
                width: `calc(${100 / segment.columns}% - 4px)`,
              }}
            />)}
          </div>
        })}
      </div>
    </div>
  </div>
}

function MonthView({ date, events, onEventClick, onSelectDate }) {
  const dates = useMemo(() => getMonthGridDates(date.getFullYear(), date.getMonth()), [date])
  return <div className="family-calendar-month-scroll">
    <div className="family-calendar-month-view" role="grid" aria-label={formatCalendarHeading(date, 'month')}>
      {weekdayNames.map((day) => <div className="family-calendar-weekday" role="columnheader" key={day}>{day}</div>)}
      {dates.map((cellDate) => {
        const inMonth = cellDate.getMonth() === date.getMonth()
        const dayEvents = getEventsForDate(events, cellDate)
        return <div className={`family-calendar-month-cell ${inMonth ? '' : 'is-outside-month'} ${isSameDay(cellDate, new Date()) ? 'is-today' : ''} ${isSameDay(cellDate, date) ? 'is-selected' : ''}`} role="gridcell" key={getDateKey(cellDate)}>
          <button type="button" className="family-calendar-month-day" onClick={() => onSelectDate(cellDate)} aria-label={`Open ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(cellDate)}`}>
            <span>{cellDate.getDate()}</span>
          </button>
          <div className="family-calendar-month-events">
            {dayEvents.slice(0, 3).map((event) => <CalendarEventButton key={`${event.connectionId}:${event.calendarId}:${event.id}`} event={event} onClick={onEventClick} compact />)}
            {dayEvents.length > 3 && <button className="family-calendar-more" type="button" onClick={() => onSelectDate(cellDate)}>+{dayEvents.length - 3} more</button>}
          </div>
        </div>
      })}
    </div>
  </div>
}

function MiniMonth({ year, month, selectedDate, events, onSelectDate, onSelectMonth }) {
  const dates = getMonthGridDates(year, month)
  const firstWeek = dates.slice(0, 7)
  const weeks = []
  for (let index = 0; index < dates.length; index += 7) {
    const week = dates.slice(index, index + 7)
    if (week.some((day) => day.getMonth() === month)) weeks.push(week)
  }
  return <section className="family-calendar-mini-month" aria-label={new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, month, 1))}>
    <button className="family-calendar-mini-title" type="button" onClick={() => onSelectMonth(new Date(year, month, 1))}>
      {new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(year, month, 1))}
    </button>
    <div className="family-calendar-mini-grid">
      {firstWeek.map((day, index) => <span className="family-calendar-mini-weekday" key={`weekday-${index}`}>{weekdayNames[index][0]}</span>)}
      {weeks.flat().map((day) => {
        const hasEvents = events.some((event) => eventOccursOnDate(event, day))
        return <button
          className={`family-calendar-mini-day ${isSameDay(day, new Date()) ? 'is-today' : ''} ${isSameDay(day, selectedDate) ? 'is-selected' : ''} ${hasEvents ? 'has-events' : ''}`}
          type="button"
          key={getDateKey(day)}
          onClick={() => onSelectDate(day)}
          aria-label={`${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(day)}${hasEvents ? ', has events' : ''}`}
        >{day.getDate()}</button>
      })}
    </div>
  </section>
}

function YearView({ date, selectedDate, events, onSelectDate, onSelectMonth }) {
  return <div className="family-calendar-year-view">
    {Array.from({ length: 12 }, (_, month) => <MiniMonth key={month} year={date.getFullYear()} month={month} selectedDate={selectedDate} events={events} onSelectDate={onSelectDate} onSelectMonth={onSelectMonth} />)}
  </div>
}

function EventDetails({ event, onClose, closeButtonRef }) {
  const start = parseEventDate(event)
  const end = parseEventDate(event, 'end')
  return <div className="family-calendar-modal-backdrop" role="presentation" onMouseDown={(mouseEvent) => { if (mouseEvent.target === mouseEvent.currentTarget) onClose() }}>
    <section className="family-calendar-event-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-event-title">
      <header><span className={`family-calendar-dialog-mark color-${getEventColorIndex(event)}`}><CalendarDays size={18} /></span><button ref={closeButtonRef} type="button" className="family-calendar-icon-button" aria-label="Close event details" onClick={onClose}><X size={18} /></button></header>
      <h2 id="calendar-event-title">{event.summary?.trim() || 'Untitled event'}</h2>
      <p className="family-calendar-event-detail"><CalendarDays size={16} /><span><b>{start ? new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(start) : 'Date unavailable'}</b>{isAllDayEvent(event) && <small>All day</small>}</span></p>
      {start && end && !isAllDayEvent(event) && <p className="family-calendar-event-detail"><Clock3 size={16} /><span><b>Local time</b><small>{formatEventTime(event)}</small></span></p>}
      <p className="family-calendar-event-detail"><CalendarDays size={16} /><span><b>{event.calendarName || 'Google Calendar'}</b><small>{event.accountEmail || 'Connected account'}</small></span></p>
      {event.status && <p className="family-calendar-event-status">Status: {event.status[0].toUpperCase() + event.status.slice(1)}</p>}
      <p className="family-calendar-readonly-note">This event is read-only. Changes must be made in Google Calendar.</p>
    </section>
  </div>
}

export default function CalendarPage() {
  const [events, setEvents] = useState([])
  const [connections, setConnections] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selectedDate, setSelectedDate] = useState(() => new Date())
  const [view, setView] = useState('week')
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [eventCursors, setEventCursors] = useState({})
  const [loadingMore, setLoadingMore] = useState(false)
  const eventDialogCloseButton = useRef(null)
  const eventRange = useRef(null)
  const calendarNames = useRef({})

  useEffect(() => {
    let active = true
    async function loadCalendarEvents() {
      setLoading(true)
      setError('')
      try {
        const allConnections = await listCalendarConnections()
        if (!active) return
        setConnections(allConnections)
        setEvents([])
        setEventCursors({})
        const range = getEventRange(selectedDate, view)
        eventRange.current = range
        calendarNames.current = {}
        const connected = allConnections.filter((connection) => connection.status === 'connected')
        const results = await Promise.allSettled(connected.map(async (connection) => {
          const [selectedIds, calendars] = await Promise.all([
            getSelectedCalendarIds(connection.id),
            listAvailableCalendars(connection.id),
          ])
          const names = new Map(calendars.map((calendar) => [calendar.id, calendar.summary]))
          for (const [calendarId, name] of names) calendarNames.current[`${connection.id}:${calendarId}`] = name
          const calendarEvents = await Promise.all(selectedIds.map(async (calendarId) => {
            const page = await getCalendarEvents(connection.id, calendarId, { maxResults: 100, ...range })
            return {
              key: `${connection.id}:${calendarId}`,
              nextPageToken: page.nextPageToken || '',
              events: page.events.map((event) => ({
                ...event,
                connectionId: connection.id,
                accountEmail: connection.email,
                calendarId,
                calendarName: names.get(calendarId) || calendarId,
              })),
            }
          }))
          return calendarEvents.flat()
        }))
        if (!active) return
        const fulfilled = results.filter((result) => result.status === 'fulfilled').flatMap((result) => result.value)
        const cursors = Object.fromEntries(fulfilled.filter((page) => page.nextPageToken).map((page) => [page.key, page.nextPageToken]))
        const loadedEvents = fulfilled.flatMap((page) => page.events)
        loadedEvents.sort((left, right) => (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) - (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER))
        setEvents(loadedEvents)
        setEventCursors(cursors)
        const rejected = results.find((result) => result.status === 'rejected')
        if (rejected) {
          const message = errorMessage(rejected.reason)
          setError(message)
          showError('Calendar Events Could Not Be Loaded', message, { id: 'calendar-events-load-error' })
        }
      } catch (requestError) {
        if (!active) return
        const message = errorMessage(requestError)
        setError(message)
        showError('Calendar Events Could Not Be Loaded', message, { id: 'calendar-events-load-error' })
      } finally {
        if (active) setLoading(false)
      }
    }
    loadCalendarEvents()
    return () => { active = false }
  }, [attempt, selectedDate, view])

  async function loadMoreEvents() {
    const cursorEntries = Object.entries(eventCursors)
    const range = eventRange.current
    if (!cursorEntries.length || !range || loadingMore) return
    setLoadingMore(true)
    setError('')
    const results = await Promise.allSettled(cursorEntries.map(async ([key, pageToken]) => {
      const [connectionId, calendarId] = key.split(':')
      const page = await getCalendarEvents(connectionId, calendarId, { maxResults: 100, pageToken, ...range })
      return { key, page }
    }))
    const nextCursors = { ...eventCursors }
    const newEvents = []
    let firstError = null
    for (const result of results) {
      if (result.status === 'rejected') {
        firstError ||= result.reason
        continue
      }
      const { key, page } = result.value
      if (page.nextPageToken) nextCursors[key] = page.nextPageToken
      else delete nextCursors[key]
      const [connectionId, calendarId] = key.split(':')
      const connection = connections.find((item) => item.id === connectionId)
      newEvents.push(...page.events.map((event) => ({
        ...event,
        connectionId,
        accountEmail: connection?.email || '',
        calendarId,
        calendarName: calendarNames.current[key] || calendarId,
      })))
    }
    setEventCursors(nextCursors)
    setEvents((current) => {
      const byId = new Map(current.map((event) => [`${event.connectionId}:${event.calendarId}:${event.id}`, event]))
      for (const event of newEvents) byId.set(`${event.connectionId}:${event.calendarId}:${event.id}`, event)
      return [...byId.values()].sort((left, right) => (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) - (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER))
    })
    if (firstError) {
      const message = errorMessage(firstError)
      setError(message)
      showError('More Calendar Events Could Not Be Loaded', message, { id: 'calendar-events-more-error' })
    }
    setLoadingMore(false)
  }

  useEffect(() => {
    if (!selectedEvent) return undefined
    const previousFocus = document.activeElement
    const onKeyDown = (keyEvent) => {
      if (keyEvent.key === 'Escape') setSelectedEvent(null)
    }
    eventDialogCloseButton.current?.focus()
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [selectedEvent])

  const selectedCount = connections.reduce((count, connection) => count + (connection.selectedCalendarIds?.length || 0), 0)
  const reconnectCount = connections.filter((connection) => connection.status === 'reconnect_required').length
  const visibleDates = useMemo(() => getVisibleDates(selectedDate, view), [selectedDate, view])
  const hasConnections = connections.length > 0
  const hasSelectedCalendars = selectedCount > 0
  const visibleEventsCount = useMemo(() => {
    if (view === 'year') {
      const yearStart = new Date(selectedDate.getFullYear(), 0, 1)
      const nextYear = new Date(selectedDate.getFullYear() + 1, 0, 1)
      return events.filter((event) => eventOccursWithinRange(event, yearStart, nextYear)).length
    }
    return events.filter((event) => visibleDates.some((date) => eventOccursOnDate(event, date))).length
  }, [events, selectedDate, view, visibleDates])

  function navigateDate(direction) {
    setSelectedDate((current) => moveCalendarDate(current, view, direction))
  }

  function selectDay(date) {
    setSelectedDate(new Date(date.getFullYear(), date.getMonth(), date.getDate()))
    setView('day')
  }

  function selectMonth(date) {
    setSelectedDate(new Date(date.getFullYear(), date.getMonth(), 1))
    setView('month')
  }

  function refreshCalendar() {
    setError('')
    setLoading(true)
    setAttempt((value) => value + 1)
  }

  return <div className="parent-subpage family-calendar-page">
    <div className="parent-page-heading"><div><p className="parent-eyebrow">ONE HOUSEHOLD, ONE VIEW</p><h1>Family calendar</h1><p>Upcoming events from the Google calendars you selected.</p></div><span className="sample-pill">READ-ONLY CALENDAR</span></div>
    <section className="parent-panel family-calendar-panel" aria-label="Family calendar">
      <div className="family-calendar-toolbar">
        <div className="family-calendar-toolbar-date">
          <button type="button" className="family-calendar-today" onClick={() => setSelectedDate(new Date())}>Today</button>
          <div className="family-calendar-step-controls">
            <button type="button" className="family-calendar-icon-button" aria-label="Previous date range" onClick={() => navigateDate(-1)}><ChevronLeft size={18} /></button>
            <button type="button" className="family-calendar-icon-button" aria-label="Next date range" onClick={() => navigateDate(1)}><ChevronRight size={18} /></button>
          </div>
          <h2>{formatCalendarHeading(selectedDate, view)}</h2>
        </div>
        <div className="family-calendar-toolbar-actions">
          <label className="family-calendar-view-select"><span className="visually-hidden">Calendar view</span><select value={view} onChange={(event) => setView(event.target.value)} aria-label="Calendar view">
            {CALENDAR_VIEWS.map((option) => <option value={option} key={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
          </select><ChevronRight size={15} /></label>
          <button type="button" className="family-calendar-add-button" disabled aria-describedby="calendar-readonly-message" title="Adding events is not available yet"><Plus size={16} /> Add event</button>
          <button type="button" className="family-calendar-refresh" onClick={refreshCalendar} disabled={loading} aria-label="Refresh calendar events"><RefreshCw size={15} className={loading ? 'is-spinning' : ''} /><span>Refresh</span></button>
        </div>
      </div>

      {loading && <div className="family-calendar-state" role="status"><span className="family-calendar-spinner" /> Loading events from your selected calendars…</div>}
      {error && <p className="parent-form-message is-error family-calendar-error" role="alert">{error} <button type="button" className="text-button" onClick={refreshCalendar}>Try again</button></p>}
      {!loading && reconnectCount > 0 && <p className="parent-inline-notice" role="status">{reconnectCount} Calendar {reconnectCount === 1 ? 'connection needs' : 'connections need'} reconnecting. <Link to="/parent/accounts">Manage connected accounts</Link>.</p>}
      {!loading && !hasConnections && <div className="family-calendar-empty"><CalendarDays size={27} /><h3>No Google Calendar connected</h3><p>Connect an account and choose which calendars to display.</p><Link className="small-parent-button" to="/parent/accounts">Connect an account</Link></div>}
      {!loading && hasConnections && !hasSelectedCalendars && <div className="family-calendar-empty"><CalendarDays size={27} /><h3>No calendars selected</h3><p>Select at least one calendar to see its upcoming events here.</p><Link className="small-parent-button" to="/parent/accounts">Choose calendars</Link></div>}
      {!loading && hasSelectedCalendars && <>
        {view === 'day' || view === 'week'
          ? <TimeGrid dates={view === 'day' ? [selectedDate] : visibleDates} events={events} onEventClick={setSelectedEvent} onSelectDate={selectDay} />
          : view === 'month'
            ? <MonthView date={selectedDate} events={events} onEventClick={setSelectedEvent} onSelectDate={selectDay} />
            : <YearView date={selectedDate} selectedDate={selectedDate} events={events} onSelectDate={selectDay} onSelectMonth={selectMonth} />}
        {visibleEventsCount === 0 && !error && <p className="family-calendar-empty-range">No events to show for this {view}.</p>}
      </>}
      {!loading && Object.keys(eventCursors).length > 0 && <button className="button small-parent-button calendar-load-more" type="button" disabled={loadingMore} onClick={loadMoreEvents}>{loadingMore ? 'Loading more events…' : 'Load more events'}</button>}
      <p className="family-calendar-readonly-footer" id="calendar-readonly-message">Events are read from your selected calendars. ParentSOS cannot add, edit, or delete Google Calendar events.</p>
    </section>
    {selectedEvent && <EventDetails event={selectedEvent} onClose={() => setSelectedEvent(null)} closeButtonRef={eventDialogCloseButton} />}
  </div>
}
