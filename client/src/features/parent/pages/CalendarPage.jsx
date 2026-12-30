import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock3, MapPin, Plus, RefreshCw, ShieldCheck, Trash2, X } from 'lucide-react'
import { createCalendarEvent, deleteCalendarEvent, getCalendarEvents, getCalendarWriteAuthorizationUrl, getSelectedCalendarIds, listAvailableCalendars, listCalendarConnections, updateCalendarEvent } from '../services/calendarService'
import { CalendarEventButton } from '../components/CalendarEventButton'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { showError, showSuccess, showWarning } from '../../../components/ui/notifications/toastService'
import { createCalendarEventFormValues, getBrowserTimeZone, getCalendarApiErrorMessage, getCalendarPageState, getCalendarWritePermissionState, validateCalendarEventForm } from '../services/calendarEventForm'
import { getOAuthCallbackFailureMessage, getOAuthPopupClosedMessage } from '../services/oauthMessages'
import { launchOAuthPopup } from '../services/oauthPopup'
import {
  CALENDAR_DAY_END_HOUR,
  CALENDAR_HOUR_HEIGHT,
  CALENDAR_VIEWS,
  eventOccursOnDate,
  eventOccursWithinRange,
  findLinkedCalendarEvent,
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
  if (error.status === 429) return 'Google Calendar is temporarily rate-limiting requests. Try again shortly.'
  if (error.status === 502) return 'Google Calendar could not be reached. Try again shortly.'
  if (error.status === 503) return 'Google Calendar is unavailable right now. Please try again later.'
  return 'Calendar events could not load. Check your connection and try again.'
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

function TimeGrid({ dates, events, onEventClick, onSelectDate, onCreateEvent }) {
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
            {hourLabels.map((hour) => <button
              key={`create-slot-${getDateKey(date)}-${hour}`}
              type="button"
              className="family-calendar-time-slot"
              style={{ top: `${hour * CALENDAR_HOUR_HEIGHT}px`, height: `${CALENDAR_HOUR_HEIGHT}px` }}
              aria-label={`Create an event on ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(date)} around ${formatHour(hour)}`}
              onClick={(clickEvent) => {
                const bounds = clickEvent.currentTarget.getBoundingClientRect()
                const offset = Math.max(0, clickEvent.clientY - bounds.top)
                const quarterHour = Math.min(45, Math.floor(offset / (CALENDAR_HOUR_HEIGHT / 4)) * 15)
                onCreateEvent(date, hour * 60 + quarterHour)
              }}
            />)}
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

function MonthView({ date, events, onEventClick, onSelectDate, onCreateEvent }) {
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
          <button type="button" className="family-calendar-month-add" aria-label={`Create an event on ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(cellDate)}`} onClick={() => onCreateEvent(cellDate, 9 * 60)}><Plus size={13} /></button>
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

export function CalendarEventDetails({ event, onClose, closeButtonRef, canWriteEvents, canEditCalendar, onEdit, onDelete, onAuthorizeWrite, authorizing }) {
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
      {event.location && <p className="family-calendar-event-detail"><MapPin size={16} /><span><b>Location</b><small>{event.location}</small></span></p>}
      <div className="calendar-event-dialog-actions">
        {canWriteEvents && canEditCalendar && !isAllDayEvent(event) && <button className="button small-parent-button" type="button" onClick={onEdit}>Edit event</button>}
        {canWriteEvents && canEditCalendar && <button className="account-action deletion-action" type="button" onClick={onDelete}><Trash2 size={13} />Delete event</button>}
        {!canWriteEvents && canEditCalendar && event.connectionStatus !== 'reconnect_required' && <button className="button small-parent-button" type="button" disabled={authorizing} onClick={onAuthorizeWrite}><ShieldCheck size={14} />{authorizing ? 'Waiting for Google…' : 'Enable event changes'}</button>}
        {event.connectionStatus === 'reconnect_required' && <Link className="account-action" to="/parent/accounts">Reconnect account</Link>}
      </div>
      <p className="family-calendar-readonly-note">{isAllDayEvent(event) ? 'All-day events can be viewed here, but editing them isn’t available yet.' : !canEditCalendar ? 'This Google account has view-only access to this calendar.' : 'Changes require your optional Google Calendar event permission. ParentSOS never sends invitations or edits events without your action.'}</p>
    </section>
  </div>
}

export function CalendarEventFormDialog({ formState, calendarOptions, errors, busy, authorizing, authorizationMessage, onChange, onSubmit, onClose, onAuthorizeWrite }) {
  if (!formState) return null
  const { mode, values } = formState
  const selectedCalendar = calendarOptions.find((option) => option.connectionId === values.connectionId && option.calendarId === values.calendarId)
  const writePermissionState = getCalendarWritePermissionState(selectedCalendar?.connection)
  const canWrite = writePermissionState === 'authorized'
  const canEditCalendar = !selectedCalendar?.accessRole || ['writer', 'owner'].includes(selectedCalendar.accessRole)
  const reconnectRequired = writePermissionState === 'reconnect-required'
  const update = (field) => (event) => onChange({ ...values, [field]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })

  return <div className="family-calendar-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
    <section className="family-calendar-event-dialog calendar-event-form-dialog" role="dialog" aria-modal="true" aria-labelledby="calendar-event-form-title">
      <header><span className="family-calendar-dialog-mark color-0"><CalendarDays size={18} /></span><button type="button" className="family-calendar-icon-button" aria-label="Close event form" onClick={onClose} disabled={busy}><X size={18} /></button></header>
      <h2 id="calendar-event-form-title">{mode === 'create' ? 'Create event' : 'Update event'}</h2>
      {calendarOptions.length === 0
        ? <p className="parent-inline-notice">Select a calendar in <Link to="/parent/accounts">Connected Accounts</Link> before creating an event.</p>
        : <form className="calendar-event-form" onSubmit={onSubmit} noValidate aria-busy={busy}>
          <label>Calendar<select value={`${values.connectionId}::${values.calendarId}`} onChange={(event) => {
            const option = calendarOptions.find((item) => `${item.connectionId}::${item.calendarId}` === event.target.value)
            if (option) onChange({ ...values, connectionId: option.connectionId, calendarId: option.calendarId })
          }} disabled={mode === 'update' || busy}>
            {calendarOptions.map((option) => <option value={`${option.connectionId}::${option.calendarId}`} key={`${option.connectionId}:${option.calendarId}`}>{option.calendarName} · {option.connection.email}{option.accessRole && !['writer', 'owner'].includes(option.accessRole) ? ' · View only' : ''}</option>)}
          </select>{errors.calendarId && <small className="calendar-field-error">{errors.calendarId}</small>}</label>
          <label>Event title<input value={values.title} onChange={update('title')} maxLength={200} required aria-invalid={Boolean(errors.title)} />{errors.title && <small className="calendar-field-error">{errors.title}</small>}</label>
          <div className="calendar-event-form-row">
            <label>Start date and time<input type="datetime-local" value={values.start} onChange={update('start')} required aria-invalid={Boolean(errors.start)} />{errors.start && <small className="calendar-field-error">{errors.start}</small>}</label>
            <label>End date and time<input type="datetime-local" value={values.end} onChange={update('end')} required aria-invalid={Boolean(errors.end)} />{errors.end && <small className="calendar-field-error">{errors.end}</small>}</label>
          </div>
          <details className="calendar-event-advanced">
            <summary>More details <span>{values.timeZone}</span></summary>
            <label>Time zone<input value={values.timeZone} onChange={update('timeZone')} maxLength={100} required aria-invalid={Boolean(errors.timeZone)} />{errors.timeZone && <small className="calendar-field-error">{errors.timeZone}</small>}</label>
            {mode === 'create' ? <>
              <label>Description<textarea value={values.description} onChange={update('description')} maxLength={8192} rows={2} placeholder="Optional · up to 8,192 characters" /></label>
              <label>Location<input value={values.location} onChange={update('location')} maxLength={500} placeholder="Optional · up to 500 characters" /></label>
            </> : <fieldset className="calendar-edit-optional-fields"><legend>Update optional details</legend>
              <label className="calendar-form-checkbox"><input type="checkbox" checked={values.updateDescription} onChange={update('updateDescription')} disabled={busy} />Change description</label>
              {values.updateDescription && <textarea aria-label="New event description" value={values.description} onChange={update('description')} maxLength={8192} rows={2} placeholder="Leave blank to clear the description" />}
              <label className="calendar-form-checkbox"><input type="checkbox" checked={values.updateLocation} onChange={update('updateLocation')} disabled={busy} />Change location</label>
              {values.updateLocation && <input aria-label="New event location" value={values.location} onChange={update('location')} maxLength={500} placeholder="Leave blank to clear the location" />}
            </fieldset>}
          </details>
          {errors.timeZone && <small className="calendar-field-error">{errors.timeZone} Expand More details to change the time zone.</small>}{errors.description && <small className="calendar-field-error">{errors.description}</small>}{errors.location && <small className="calendar-field-error">{errors.location}</small>}{errors.body && <p className="parent-form-message is-error" role="alert">{errors.body}</p>}{errors.form && <p className="parent-form-message is-error" role="alert">{errors.form}</p>}
          {!canEditCalendar && <p className="parent-inline-notice" role="status">This Google account can view but cannot edit the selected calendar.</p>}
          {reconnectRequired && <p className="parent-form-message is-error" role="alert">Reconnect this Google account in <Link to="/parent/accounts">Connected Accounts</Link> before changing events.</p>}
          {writePermissionState === 'needs-authorization' && canEditCalendar && <div className="calendar-write-consent">
            <p>Allow optional Google Calendar event access to create or update timed events. Google will ask only if this account has not already granted it.</p>
            <button className="account-action" type="button" disabled={authorizing || !selectedCalendar} onClick={() => onAuthorizeWrite(values.connectionId)}><ShieldCheck size={14} />{authorizing ? 'Waiting for Google…' : 'Allow event changes'}</button>
          </div>}
          {authorizationMessage && <p className="parent-inline-notice" role="status">{authorizationMessage}</p>}
          {errors.request && <p className="parent-form-message is-error" role="alert">{errors.request}</p>}
          <p className="calendar-event-capabilities">Timed events only. All-day events, recurrence, guests, and reminders aren’t supported yet.</p>
          <footer className="calendar-event-form-actions"><button className="account-action" type="button" onClick={onClose} disabled={busy}>Cancel</button><button className="button small-parent-button" type="submit" disabled={busy || !canWrite || !canEditCalendar || reconnectRequired}>{busy ? 'Saving…' : mode === 'create' ? 'Save' : 'Save changes'}</button></footer>
        </form>}
    </section>
  </div>
}

export function CalendarEmptyState({ state }) {
  if (state === 'not-connected') {
    return <div className="family-calendar-empty"><CalendarDays size={27} /><h3>No Google Calendar connected</h3><p>Connect an account and choose which calendars to display.</p><Link className="small-parent-button" to="/parent/accounts">Connect Google Calendar</Link></div>
  }
  if (state === 'reconnect-required') {
    return <div className="family-calendar-empty"><CalendarDays size={27} /><h3>Reconnect Google Calendar</h3><p>Your saved calendar connection needs attention before events can be shown.</p><Link className="small-parent-button" to="/parent/accounts">Manage connected accounts</Link></div>
  }
  if (state === 'no-calendars') {
    return <div className="family-calendar-empty"><CalendarDays size={27} /><h3>No calendars selected</h3><p>Select at least one calendar to see its upcoming events here.</p><Link className="small-parent-button" to="/parent/accounts">Choose calendars</Link></div>
  }
  return null
}

export default function CalendarPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const linkedCalendarEvent = location.state?.dashboardCalendarEvent
  const [events, setEvents] = useState([])
  const [connections, setConnections] = useState([])
  const [calendarOptions, setCalendarOptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selectedDate, setSelectedDate] = useState(() => parseEventDate(linkedCalendarEvent) || new Date())
  const [view, setView] = useState(() => linkedCalendarEvent ? 'day' : 'week')
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [eventCursors, setEventCursors] = useState({})
  const [loadingMore, setLoadingMore] = useState(false)
  const [formState, setFormState] = useState(null)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [savingEvent, setSavingEvent] = useState(false)
  const [eventPendingDeletion, setEventPendingDeletion] = useState(null)
  const [deletingEvent, setDeletingEvent] = useState(false)
  const [authorizingConnectionId, setAuthorizingConnectionId] = useState('')
  const [authorizationMessage, setAuthorizationMessage] = useState('')
  const eventDialogCloseButton = useRef(null)
  const oauthPopup = useRef(null)
  const mounted = useRef(true)
  const eventRange = useRef(null)
  const calendarNames = useRef({})
  const pendingDashboardEvent = useRef(linkedCalendarEvent || null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      oauthPopup.current?.cancel()
    }
  }, [])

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
        setCalendarOptions([])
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
          const calendarById = new Map(calendars.map((calendar) => [calendar.id, calendar]))
          for (const [calendarId, name] of names) calendarNames.current[`${connection.id}:${calendarId}`] = name
          const selectedOptions = selectedIds.map((calendarId) => ({
            connectionId: connection.id,
            connection,
            calendarId,
            calendarName: names.get(calendarId) || calendarId,
            accessRole: calendarById.get(calendarId)?.accessRole,
          }))
          const calendarEvents = await Promise.all(selectedIds.map(async (calendarId) => {
            const page = await getCalendarEvents(connection.id, calendarId, { maxResults: 100, ...range })
            return {
              key: `${connection.id}:${calendarId}`,
              nextPageToken: page.nextPageToken || '',
              events: page.events.map((event) => ({
                ...event,
                connectionId: connection.id,
                accountEmail: connection.email,
                connectionStatus: connection.status,
                canWriteEvents: connection.canWriteEvents,
                calendarId,
                calendarName: names.get(calendarId) || calendarId,
                calendarAccessRole: calendarById.get(calendarId)?.accessRole,
              })),
            }
          }))
          return { calendarOptions: selectedOptions, pages: calendarEvents.flat() }
        }))
        if (!active) return
        const reconnectConnectionIds = new Set(results.flatMap((result, index) =>
          result.status === 'rejected' && result.reason?.status === 409
            ? [connected[index]?.id].filter(Boolean)
            : [],
        ))
        if (reconnectConnectionIds.size) {
          setConnections((current) => current.map((connection) =>
            reconnectConnectionIds.has(connection.id)
              ? { ...connection, status: 'reconnect_required', canWriteEvents: false }
              : connection,
          ))
        }
        const fulfilled = results.filter((result) => result.status === 'fulfilled').map((result) => result.value)
        const pages = fulfilled.flatMap((result) => result.pages)
        setCalendarOptions(fulfilled.flatMap((result) => result.calendarOptions))
        const cursors = Object.fromEntries(pages.filter((page) => page.nextPageToken).map((page) => [page.key, page.nextPageToken]))
        const loadedEvents = pages.flatMap((page) => page.events)
        loadedEvents.sort((left, right) => (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) - (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER))
        setEvents(loadedEvents)
        setEventCursors(cursors)
        if (pendingDashboardEvent.current) {
          const match = findLinkedCalendarEvent(loadedEvents, pendingDashboardEvent.current)
          if (match) {
            setSelectedEvent(match)
            navigate(location.pathname, { replace: true, state: null })
          }
          pendingDashboardEvent.current = null
        }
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
  }, [attempt, location.pathname, navigate, selectedDate, view])

  async function authorizeCalendarWrites(connectionId) {
    const connection = connections.find((item) => item.id === connectionId)
    const permissionState = getCalendarWritePermissionState(connection)
    if (permissionState === 'authorized') return true
    if (permissionState === 'reconnect-required') {
      setAuthorizationMessage('Reconnect this Google Calendar account in Connected Accounts before continuing.')
      return false
    }
    if (authorizingConnectionId === connectionId) return false
    const url = getCalendarWriteAuthorizationUrl(connectionId)
    const flow = launchOAuthPopup({
      url,
      provider: 'calendar',
      intent: 'write',
      verifyCompletion: async () => {
        const currentConnections = await listCalendarConnections()
        return Boolean(currentConnections.find(
          (item) => item.id === connectionId &&
            item.status === 'connected' &&
            item.canWriteEvents,
        ))
      },
    })
    if (!flow.opened) {
      if (flow.reason === 'busy') {
        setAuthorizationMessage('Another authorization window is already open. Finish or close it before starting another.')
        return false
      }
      setAuthorizationMessage('The authorization window was blocked. Allow pop-ups for ParentSOS and try again.')
      return false
    }
    oauthPopup.current = flow
    setAuthorizingConnectionId(connectionId)
    setAuthorizationMessage('Approve the optional event permission in Google. Your existing read access is unchanged.')
    try {
      const outcome = await flow.result
      if (!mounted.current || outcome.status === 'cancelled') return false

      const currentConnections = await listCalendarConnections()
      if (!mounted.current) return false
      setConnections(currentConnections)
      setCalendarOptions((current) => current.map((option) => {
        const latest = currentConnections.find((item) => item.id === option.connectionId)
        return latest ? { ...option, connection: latest } : option
      }))
      const updated = currentConnections.find((item) => item.id === connectionId)
      if (updated?.status === 'connected' && updated.canWriteEvents) {
        setAuthorizationMessage('Event changes are enabled for this calendar account.')
        showSuccess('Calendar access updated', 'Event changes are now enabled.')
        return true
      }
      if (updated?.status === 'reconnect_required') {
        setAuthorizationMessage('Reconnect this Google Calendar account in Connected Accounts before continuing.')
        return false
      }
      if (outcome.status === 'failure') {
        const message = getOAuthCallbackFailureMessage('calendar', { code: outcome.code })
        setAuthorizationMessage(message)
        if (outcome.code?.endsWith('_AUTHORIZATION_CANCELLED')) {
          showWarning('Calendar authorization cancelled', message)
        } else {
          showError('Calendar event access not enabled', message)
        }
        return false
      }
      const popupClosed = outcome.status === 'closed'
      const message = getOAuthPopupClosedMessage(
        'calendar',
        popupClosed,
        'write',
        outcome.status === 'timeout',
      )
      setAuthorizationMessage(message)
      showError('Calendar event access not enabled', message)
      return false
    } catch (error) {
      if (mounted.current) {
        const message = getCalendarApiErrorMessage(error)
        setAuthorizationMessage(message)
        showError('Calendar authorization failed', message)
      }
      return false
    } finally {
      if (oauthPopup.current === flow) oauthPopup.current = null
      if (mounted.current) setAuthorizingConnectionId('')
    }
  }

  function openCreateForm(startAt) {
    const option = calendarOptions.find((item) => item.connection.canWriteEvents) || calendarOptions[0]
    let quickStart = startAt
    if (!quickStart) {
      const date = new Date(selectedDate)
      let minute = 9 * 60
      if (isSameDay(date, new Date())) {
        const nextHour = new Date()
        nextHour.setHours(nextHour.getHours() + 1, 0, 0, 0)
        if (isSameDay(date, nextHour)) minute = nextHour.getHours() * 60
        else date.setDate(date.getDate() + 1)
      }
      quickStart = { date, minute }
    }
    const values = createCalendarEventFormValues({ calendarId: option?.calendarId || '', timeZone: getBrowserTimeZone(), startAt: quickStart })
    values.connectionId = option?.connectionId || ''
    setFormState({ mode: 'create', values, initialValues: { ...values }, event: null })
    setCreateMenuOpen(false)
    setFormErrors({})
    setAuthorizationMessage('')
  }

  function openEditForm(event) {
    const values = createCalendarEventFormValues({ event, timeZone: getBrowserTimeZone() })
    values.connectionId = event.connectionId
    const initialValues = { ...values }
    setFormState({ mode: 'update', values, initialValues, event })
    setFormErrors({})
    setAuthorizationMessage('')
    setSelectedEvent(null)
  }

  async function submitEventForm(submitEvent) {
    submitEvent.preventDefault()
    if (!formState) return
    const { mode, values, initialValues, event } = formState
    const validation = validateCalendarEventForm(values, { mode, initialValues })
    setFormErrors(validation.errors)
    if (!validation.valid) return
    const option = calendarOptions.find((item) => item.connectionId === values.connectionId && item.calendarId === values.calendarId)
    if (!option?.connection.canWriteEvents) {
      if (option?.connection.status === 'connected') await authorizeCalendarWrites(values.connectionId)
      else setFormErrors({ request: 'Reconnect this account in Connected Accounts before changing events.' })
      return
    }

    setSavingEvent(true)
    try {
      let savedEvent
      if (mode === 'create') {
        savedEvent = await createCalendarEvent(values.connectionId, validation.payload)
        showSuccess('Event created', 'Your calendar has been updated.')
      } else {
        savedEvent = await updateCalendarEvent(values.connectionId, event.id, validation.payload)
        showSuccess('Event updated', 'Your calendar has been updated.')
      }
      setFormState(null)
      setSelectedEvent(null)
      const savedDate = parseEventDate(savedEvent) || parseEventDate(event)
      if (savedDate) {
        setSelectedDate(new Date(savedDate.getFullYear(), savedDate.getMonth(), savedDate.getDate()))
        setView('day')
      }
      setAttempt((value) => value + 1)
    } catch (error) {
      const requestError = getCalendarApiErrorMessage(error)
      const details = error.details && typeof error.details === 'object' ? error.details : {}
      setFormErrors({ ...details, request: requestError })
      if (error.status === 409) {
        setConnections((current) => current.map((connection) => connection.id === values.connectionId ? { ...connection, status: 'reconnect_required', canWriteEvents: false } : connection))
        setCalendarOptions((current) => current.map((option) => option.connectionId === values.connectionId ? { ...option, connection: { ...option.connection, status: 'reconnect_required', canWriteEvents: false } } : option))
      } else if (error.code === 'CALENDAR_WRITE_AUTHORIZATION_REQUIRED') {
        setConnections((current) => current.map((connection) => connection.id === values.connectionId ? { ...connection, canWriteEvents: false } : connection))
        setCalendarOptions((current) => current.map((option) => option.connectionId === values.connectionId ? { ...option, connection: { ...option.connection, canWriteEvents: false } } : option))
      }
    } finally {
      setSavingEvent(false)
    }
  }

  async function confirmEventDeletion() {
    if (!eventPendingDeletion) return
    setDeletingEvent(true)
    try {
      await deleteCalendarEvent(
        eventPendingDeletion.connectionId,
        eventPendingDeletion.id,
        eventPendingDeletion.calendarId,
      )
      showSuccess('Event deleted', 'The event was removed from Google Calendar.')
      setEvents((current) => current.filter((event) => !(
        event.connectionId === eventPendingDeletion.connectionId &&
        event.calendarId === eventPendingDeletion.calendarId &&
        event.id === eventPendingDeletion.id
      )))
      setEventPendingDeletion(null)
      setAttempt((value) => value + 1)
    } finally {
      setDeletingEvent(false)
    }
  }

  function handleEventDeletionError(error) {
    const message = error.code === 'CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED'
      ? 'This recurring series cannot be deleted here. Open an individual occurrence and delete that instead.'
      : getCalendarApiErrorMessage(error)
    showError('Event Could Not Be Deleted', message)
    if (error.code === 'CALENDAR_RECONNECT_REQUIRED' && eventPendingDeletion) {
      setConnections((current) => current.map((connection) => connection.id === eventPendingDeletion.connectionId
        ? { ...connection, status: 'reconnect_required', canWriteEvents: false }
        : connection))
    }
  }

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
        connectionStatus: connection?.status,
        canWriteEvents: connection?.canWriteEvents,
        calendarId,
        calendarName: calendarNames.current[key] || calendarId,
        calendarAccessRole: calendarOptions.find((option) => option.connectionId === connectionId && option.calendarId === calendarId)?.accessRole,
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

  const reconnectCount = connections.filter((connection) => connection.status === 'reconnect_required').length
  const visibleDates = useMemo(() => getVisibleDates(selectedDate, view), [selectedDate, view])
  const calendarState = getCalendarPageState(connections)
  const hasSelectedCalendars = calendarState === 'events'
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
    <div className="parent-page-heading"><div><p className="parent-eyebrow">ONE HOUSEHOLD, ONE VIEW</p><h1>Family calendar</h1><p>Upcoming events from your selected Google calendars.</p></div><span className="sample-pill">GOOGLE CALENDAR</span></div>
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
          <div className="family-calendar-create-menu">
            <button type="button" className="family-calendar-create-button" aria-haspopup="menu" aria-expanded={createMenuOpen} onClick={() => setCreateMenuOpen((open) => !open)}><Plus size={15} /> Create <ChevronDown size={13} /></button>
            {createMenuOpen && <div className="family-calendar-create-menu-list" role="menu" aria-label="Create in Google Calendar">
              <button type="button" role="menuitem" onClick={() => openCreateForm()}>Event <small>Timed calendar event</small></button>
              <button type="button" role="menuitem" disabled title="Google Tasks is not connected in ParentSOS">Task <small>Not available yet</small></button>
            </div>}
          </div>
          <button type="button" className="family-calendar-refresh" onClick={refreshCalendar} disabled={loading} aria-label="Refresh calendar events"><RefreshCw size={15} className={loading ? 'is-spinning' : ''} /><span>Refresh</span></button>
        </div>
      </div>

      {loading && <div className="family-calendar-state" role="status"><span className="family-calendar-spinner" /> Loading events from your selected calendars…</div>}
      {error && <p className="parent-form-message is-error family-calendar-error" role="alert">{error} <button type="button" className="text-button" onClick={refreshCalendar}>Try again</button></p>}
      {!loading && reconnectCount > 0 && <p className="parent-inline-notice" role="status">{reconnectCount} Calendar {reconnectCount === 1 ? 'connection needs' : 'connections need'} reconnecting. <Link to="/parent/accounts">Manage connected accounts</Link>.</p>}
      {!loading && <CalendarEmptyState state={calendarState} />}
      {!loading && hasSelectedCalendars && <>
        {view === 'day' || view === 'week'
            ? <TimeGrid dates={view === 'day' ? [selectedDate] : visibleDates} events={events} onEventClick={setSelectedEvent} onSelectDate={selectDay} onCreateEvent={(date, minute) => openCreateForm({ date, minute })} />
            : view === 'month'
              ? <MonthView date={selectedDate} events={events} onEventClick={setSelectedEvent} onSelectDate={selectDay} onCreateEvent={(date, minute) => openCreateForm({ date, minute })} />
            : <YearView date={selectedDate} selectedDate={selectedDate} events={events} onSelectDate={selectDay} onSelectMonth={selectMonth} />}
        {visibleEventsCount === 0 && !error && <p className="family-calendar-empty-range">No events to show for this {view}.</p>}
      </>}
      {!loading && Object.keys(eventCursors).length > 0 && <button className="button small-parent-button calendar-load-more" type="button" disabled={loadingMore} onClick={loadMoreEvents}>{loadingMore ? 'Loading more events…' : 'Load more events'}</button>}
        <p className="family-calendar-readonly-footer" id="calendar-readonly-message">Create, edit timed events, and delete supported events after authorizing optional Google event access. ParentSOS does not send invitations; recurring series deletion is not supported.</p>
    </section>
      {selectedEvent && <CalendarEventDetails
       event={selectedEvent}
       canWriteEvents={Boolean(connections.find((connection) => connection.id === selectedEvent.connectionId)?.canWriteEvents)}
       canEditCalendar={!selectedEvent.calendarAccessRole || ['writer', 'owner'].includes(selectedEvent.calendarAccessRole)}
       authorizing={authorizingConnectionId === selectedEvent.connectionId}
       onClose={() => setSelectedEvent(null)}
       closeButtonRef={eventDialogCloseButton}
        onEdit={() => openEditForm(selectedEvent)}
        onDelete={() => { setEventPendingDeletion(selectedEvent); setSelectedEvent(null) }}
        onAuthorizeWrite={() => authorizeCalendarWrites(selectedEvent.connectionId)}
      />}
     <CalendarEventFormDialog
       formState={formState}
       calendarOptions={calendarOptions}
       errors={formErrors}
       busy={savingEvent}
       authorizing={Boolean(authorizingConnectionId)}
       authorizationMessage={authorizationMessage}
       onChange={(values) => {
         setFormState((current) => current ? { ...current, values } : current)
         setFormErrors((current) => {
           const next = { ...current, request: '', form: '' }
           for (const field of ['calendarId', 'title', 'start', 'end', 'timeZone', 'description', 'location']) {
             if (formState?.values[field] !== values[field]) delete next[field]
           }
           return next
         })
       }}
       onSubmit={submitEventForm}
       onClose={() => { if (!savingEvent) { setFormState(null); setFormErrors({}) } }}
        onAuthorizeWrite={authorizeCalendarWrites}
      />
      <ConfirmDialog
        className="parent-glass-dialog"
        open={Boolean(eventPendingDeletion)}
        onOpenChange={(open) => { if (!open && !deletingEvent) setEventPendingDeletion(null) }}
        eyebrow="Delete calendar event"
        title={`Delete “${eventPendingDeletion?.summary?.trim() || 'Untitled event'}”?`}
        description="This event will be permanently removed from the selected Google Calendar. No invitations will be sent."
        confirmText="Delete event"
        cancelText="Keep event"
        variant="destructive"
        onConfirm={confirmEventDeletion}
        onError={handleEventDeletionError}
        isLoading={deletingEvent}
      />
   </div>
}
