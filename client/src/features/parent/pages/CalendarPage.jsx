// My Calendar
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, Clock3, MapPin, Plus, ShieldCheck, Trash2, X } from 'lucide-react'
import {
  createCalendarEvent,
  deleteCalendarEvent,
  getCalendarEvents,
  getCalendarWriteAuthorizationUrl,
  getSelectedCalendarIds,
  listAvailableCalendars,
  listCalendarConnections,
  updateCalendarEvent,
} from '../services/calendarService'
import {
  CalendarFilters,
  CalendarOverlapNotice,
  CalendarToolbar,
} from '../components/CalendarToolbar'
import { CalendarSmallMonth } from '../components/CalendarSmallMonth'
import { CalendarTimeGrid } from '../components/CalendarTimeGrid'
import { CalendarWeekList } from '../components/CalendarWeekList'
import { CalendarEventButton } from '../components/CalendarEventButton'
import { ConnectDetails } from '../components/ConnectDetails'
import { EventTimeFields } from '../components/EventTimeFields'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { showError, showSuccess } from '../../../components/ui/notifications/toastService'
import {
  createCalendarEventFormValues,
  getBrowserTimeZone,
  getCalendarApiErrorMessage,
  getCalendarPageState,
  getCalendarWritePermissionState,
  validateCalendarEventForm,
} from '../services/calendarEventForm'
import { connectionDetails } from '../services/connectionSetup'
import {
  getOAuthCallbackFailureMessage,
  getOAuthPopupClosedMessage,
} from '../services/oauthMessages'
import { launchOAuthPopup } from '../services/oauthPopup'
import {
  CALENDAR_COLORS,
  eventOccursOnDate,
  eventOccursWithinRange,
  findLinkedCalendarEvent,
  findOverlaps,
  formatCalendarHeading,
  formatEventTime,
  getCalendarKey,
  getDateKey,
  getEventColorIndex,
  getEventsForDate,
  getMonthGridDates,
  getVisibleDates,
  isAllDayEvent,
  isSameDay,
  moveCalendarDate,
  parseCalendarDate,
  parseEventDate,
} from '../services/calendarView'
import './CalendarPage.css'

const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function errorMessage(error) {
  if (error.status === 401)
    return 'Your session has expired. Sign in again to load calendar events.'
  if (error.status === 404)
    return 'A selected calendar or connection is no longer available. Review Connected Accounts.'
  if (error.status === 409)
    return 'A Calendar connection needs to be reconnected before its events can be loaded.'
  if (error.status === 429)
    return 'Google Calendar is temporarily rate-limiting requests. Try again shortly.'
  if (error.status === 502)
    return 'Google Calendar could not be reached. Try again shortly.'
  if (error.status === 503)
    return 'Google Calendar is unavailable right now. Please try again later.'
  return 'Calendar events could not load. Check your connection and try again.'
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

// Month view
function MonthView({ date, events, onEventClick, onSelectDate, onCreateEvent }) {
  const dates = useMemo(
    () => getMonthGridDates(date.getFullYear(), date.getMonth()),
    [date],
  )
  return (
    <div className="family-calendar-month-scroll">
      <div
        className="family-calendar-month-view"
        role="grid"
        aria-label={formatCalendarHeading(date, 'month')}
      >
        {weekdayNames.map((day) => (
          <div className="family-calendar-weekday" role="columnheader" key={day}>
            {day}
          </div>
        ))}
        {dates.map((cellDate) => {
          const inMonth = cellDate.getMonth() === date.getMonth()
          const dayEvents = getEventsForDate(events, cellDate)
          return (
            <div
              className={`family-calendar-month-cell ${inMonth ? '' : 'is-outside-month'} ${isSameDay(cellDate, new Date()) ? 'is-today' : ''} ${isSameDay(cellDate, date) ? 'is-selected' : ''}`}
              role="gridcell"
              key={getDateKey(cellDate)}
            >
              <button
                type="button"
                className="family-calendar-month-day"
                onClick={() => onSelectDate(cellDate)}
                aria-label={`Open ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(cellDate)}`}
              >
                <span>{cellDate.getDate()}</span>
              </button>
              <button
                type="button"
                className="family-calendar-month-add"
                aria-label={`Create an event on ${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(cellDate)}`}
                onClick={() => onCreateEvent(cellDate, 9 * 60)}
              >
                <Plus size={13} />
              </button>
              <div className="family-calendar-month-events">
                {dayEvents.slice(0, 3).map((event) => (
                  <CalendarEventButton
                    key={`${event.connectionId}:${event.calendarId}:${event.id}`}
                    event={event}
                    onClick={onEventClick}
                    compact
                  />
                ))}
                {dayEvents.length > 3 && (
                  <button
                    className="family-calendar-more"
                    type="button"
                    onClick={() => onSelectDate(cellDate)}
                  >
                    +{dayEvents.length - 3} more
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

// Small month
function MiniMonth({ year, month, selectedDate, events, onSelectDate, onSelectMonth }) {
  const dates = getMonthGridDates(year, month)
  const firstWeek = dates.slice(0, 7)
  const weeks = []
  for (let index = 0; index < dates.length; index += 7) {
    const week = dates.slice(index, index + 7)
    if (week.some((day) => day.getMonth() === month)) weeks.push(week)
  }
  return (
    <section
      className="family-calendar-mini-month"
      aria-label={new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
      }).format(new Date(year, month, 1))}
    >
      <button
        className="family-calendar-mini-title"
        type="button"
        onClick={() => onSelectMonth(new Date(year, month, 1))}
      >
        {new Intl.DateTimeFormat(undefined, { month: 'long' }).format(
          new Date(year, month, 1),
        )}
      </button>
      <div className="family-calendar-mini-grid">
        {firstWeek.map((day, index) => (
          <span className="family-calendar-mini-weekday" key={`weekday-${index}`}>
            {weekdayNames[index][0]}
          </span>
        ))}
        {weeks.flat().map((day) => {
          const hasEvents = events.some((event) => eventOccursOnDate(event, day))
          return (
            <button
              className={`family-calendar-mini-day ${isSameDay(day, new Date()) ? 'is-today' : ''} ${isSameDay(day, selectedDate) ? 'is-selected' : ''} ${hasEvents ? 'has-events' : ''}`}
              type="button"
              key={getDateKey(day)}
              onClick={() => onSelectDate(day)}
              aria-label={`${new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(day)}${hasEvents ? ', has events' : ''}`}
            >
              {day.getDate()}
            </button>
          )
        })}
      </div>
    </section>
  )
}

// Year view
function YearView({ date, selectedDate, events, onSelectDate, onSelectMonth }) {
  return (
    <div className="family-calendar-year-view">
      {Array.from({ length: 12 }, (_, month) => (
        <MiniMonth
          key={month}
          year={date.getFullYear()}
          month={month}
          selectedDate={selectedDate}
          events={events}
          onSelectDate={onSelectDate}
          onSelectMonth={onSelectMonth}
        />
      ))}
    </div>
  )
}

// Event details
export function CalendarEventDetails({
  event,
  onClose,
  closeButtonRef,
  canWriteEvents,
  canEditCalendar,
  onEdit,
  onDelete,
  onAuthorizeWrite,
  authorizing,
}) {
  const start = parseEventDate(event)
  const end = parseEventDate(event, 'end')
  return (
    <div
      className="family-calendar-modal-backdrop"
      role="presentation"
      onMouseDown={(mouseEvent) => {
        if (mouseEvent.target === mouseEvent.currentTarget) onClose()
      }}
    >
      <section
        className="family-calendar-event-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-event-title"
      >
        <header>
          <span
            className={`family-calendar-dialog-mark color-${getEventColorIndex(event)}`}
          >
            <CalendarDays size={18} />
          </span>
          <button
            ref={closeButtonRef}
            type="button"
            className="family-calendar-icon-button"
            aria-label="Close event details"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <h2 id="calendar-event-title">{event.summary?.trim() || 'Untitled event'}</h2>
        <p className="family-calendar-event-detail">
          <CalendarDays size={16} />
          <span>
            <b>
              {start
                ? new Intl.DateTimeFormat(undefined, { dateStyle: 'full' }).format(start)
                : 'Date unavailable'}
            </b>
            {isAllDayEvent(event) && <small>All day</small>}
          </span>
        </p>
        {start && end && !isAllDayEvent(event) && (
          <p className="family-calendar-event-detail">
            <Clock3 size={16} />
            <span>
              <b>Local time</b>
              <small>{formatEventTime(event)}</small>
            </span>
          </p>
        )}
        <p className="family-calendar-event-detail">
          <CalendarDays size={16} />
          <span>
            <b>{event.calendarName || 'Google Calendar'}</b>
            <small>{event.accountEmail || 'Connected account'}</small>
          </span>
        </p>
        {event.status && (
          <p className="family-calendar-event-status">
            Status: {event.status[0].toUpperCase() + event.status.slice(1)}
          </p>
        )}
        {event.location && (
          <p className="family-calendar-event-detail">
            <MapPin size={16} />
            <span>
              <b>Location</b>
              <small>{event.location}</small>
            </span>
          </p>
        )}
        <div className="calendar-event-dialog-actions">
          {canWriteEvents && canEditCalendar && !isAllDayEvent(event) && (
            <button className="button small-parent-button" type="button" onClick={onEdit}>
              Edit event
            </button>
          )}
          {canWriteEvents && canEditCalendar && (
            <button
              className="account-action deletion-action"
              type="button"
              onClick={onDelete}
            >
              <Trash2 size={13} />
              Delete event
            </button>
          )}
          {!canWriteEvents &&
            canEditCalendar &&
            event.connectionStatus !== 'reconnect_required' && (
              <button
                className="button small-parent-button"
                type="button"
                disabled={authorizing}
                onClick={onAuthorizeWrite}
              >
                <ShieldCheck size={14} />
                {authorizing ? 'Waiting for Google…' : 'Allow changes'}
              </button>
            )}
          {event.connectionStatus === 'reconnect_required' && (
            <Link className="account-action" to="/parent/accounts">
              Reconnect account
            </Link>
          )}
        </div>
        <p className="family-calendar-readonly-note">
          {isAllDayEvent(event)
            ? 'All-day events can be viewed here, but editing them isn’t available yet.'
            : !canEditCalendar
              ? 'This Google account has view-only access to this calendar.'
              : canWriteEvents
                ? 'ParentsOS changes this event only when you ask, and never sends invitations.'
                : 'To edit or delete this event here, first allow ParentsOS to update your calendar.'}
        </p>
      </section>
    </div>
  )
}

// Add or edit event
export function CalendarEventFormDialog({
  formState,
  calendarOptions,
  errors,
  busy,
  authorizing,
  authorizationMessage,
  onChange,
  onSubmit,
  onClose,
  onAuthorizeWrite,
}) {
  if (!formState) return null
  const { mode, values } = formState
  const selectedCalendar = calendarOptions.find(
    (option) =>
      option.connectionId === values.connectionId &&
      option.calendarId === values.calendarId,
  )
  const writePermissionState = getCalendarWritePermissionState(
    selectedCalendar?.connection,
  )
  const canEditCalendar =
    !selectedCalendar?.accessRole ||
    ['writer', 'owner'].includes(selectedCalendar.accessRole)
  const reconnectRequired = writePermissionState === 'reconnect-required'
  const update = (field) => (event) =>
    onChange({
      ...values,
      [field]:
        event.target.type === 'checkbox' ? event.target.checked : event.target.value,
    })

  return (
    <div
      className="family-calendar-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose()
      }}
    >
      <section
        className="family-calendar-event-dialog calendar-event-form-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-event-form-title"
      >
        <header>
          <span className="family-calendar-dialog-mark color-0">
            <CalendarDays size={18} />
          </span>
          <button
            type="button"
            className="family-calendar-icon-button"
            aria-label="Close event form"
            onClick={onClose}
            disabled={busy}
          >
            <X size={18} />
          </button>
        </header>
        <h2 id="calendar-event-form-title">
          {mode === 'create' ? 'Create event' : 'Update event'}
        </h2>
        {calendarOptions.length === 0 ? (
          <p className="parent-inline-notice">
            Select a calendar in <Link to="/parent/accounts">Connected Accounts</Link>{' '}
            before creating an event.
          </p>
        ) : (
          <form
            className="calendar-event-form"
            onSubmit={onSubmit}
            noValidate
            aria-busy={busy}
          >
            <label>
              Calendar
              <select
                value={`${values.connectionId}::${values.calendarId}`}
                onChange={(event) => {
                  const option = calendarOptions.find(
                    (item) =>
                      `${item.connectionId}::${item.calendarId}` === event.target.value,
                  )
                  if (option)
                    onChange({
                      ...values,
                      connectionId: option.connectionId,
                      calendarId: option.calendarId,
                    })
                }}
                disabled={mode === 'update' || busy}
              >
                {calendarOptions.map((option) => (
                  <option
                    value={`${option.connectionId}::${option.calendarId}`}
                    key={`${option.connectionId}:${option.calendarId}`}
                  >
                    {option.calendarName === option.connection.email
                      ? option.calendarName
                      : `${option.calendarName} · ${option.connection.email}`}
                    {option.accessRole && !['writer', 'owner'].includes(option.accessRole)
                      ? ' · View only'
                      : ''}
                  </option>
                ))}
              </select>
              {errors.calendarId && (
                <small className="calendar-field-error">{errors.calendarId}</small>
              )}
            </label>
            <label>
              Event title
              <input
                value={values.title}
                onChange={update('title')}
                maxLength={200}
                required
                aria-invalid={Boolean(errors.title)}
              />
              {errors.title && (
                <small className="calendar-field-error">{errors.title}</small>
              )}
            </label>
            <EventTimeFields
              values={values}
              errors={errors}
              disabled={busy}
              onChange={onChange}
            />
            <details className="calendar-event-advanced">
              <summary>
                More details <span>{values.timeZone}</span>
              </summary>
              <label>
                Time zone
                <input
                  value={values.timeZone}
                  onChange={update('timeZone')}
                  maxLength={100}
                  required
                  aria-invalid={Boolean(errors.timeZone)}
                />
                {errors.timeZone && (
                  <small className="calendar-field-error">{errors.timeZone}</small>
                )}
              </label>
              {mode === 'create' ? (
                <>
                  <label>
                    Description
                    <textarea
                      value={values.description}
                      onChange={update('description')}
                      maxLength={8192}
                      rows={2}
                      placeholder="Optional · up to 8,192 characters"
                    />
                  </label>
                  <label>
                    Location
                    <input
                      value={values.location}
                      onChange={update('location')}
                      maxLength={500}
                      placeholder="Optional · up to 500 characters"
                    />
                  </label>
                </>
              ) : (
                <fieldset className="calendar-edit-optional-fields">
                  <legend>Update optional details</legend>
                  <label className="calendar-form-checkbox">
                    <input
                      type="checkbox"
                      checked={values.updateDescription}
                      onChange={update('updateDescription')}
                      disabled={busy}
                    />
                    Change description
                  </label>
                  {values.updateDescription && (
                    <textarea
                      aria-label="New event description"
                      value={values.description}
                      onChange={update('description')}
                      maxLength={8192}
                      rows={2}
                      placeholder="Leave blank to clear the description"
                    />
                  )}
                  <label className="calendar-form-checkbox">
                    <input
                      type="checkbox"
                      checked={values.updateLocation}
                      onChange={update('updateLocation')}
                      disabled={busy}
                    />
                    Change location
                  </label>
                  {values.updateLocation && (
                    <input
                      aria-label="New event location"
                      value={values.location}
                      onChange={update('location')}
                      maxLength={500}
                      placeholder="Leave blank to clear the location"
                    />
                  )}
                </fieldset>
              )}
            </details>
            {errors.timeZone && (
              <small className="calendar-field-error">
                {errors.timeZone} Expand More details to change the time zone.
              </small>
            )}
            {errors.description && (
              <small className="calendar-field-error">{errors.description}</small>
            )}
            {errors.location && (
              <small className="calendar-field-error">{errors.location}</small>
            )}
            {errors.body && (
              <p className="parent-form-message is-error" role="alert">
                {errors.body}
              </p>
            )}
            {errors.form && (
              <p className="parent-form-message is-error" role="alert">
                {errors.form}
              </p>
            )}
            {!canEditCalendar && (
              <p className="parent-inline-notice" role="status">
                This Google account can view but cannot edit the selected calendar.
              </p>
            )}
            {reconnectRequired && (
              <p className="parent-form-message is-error" role="alert">
                Reconnect this Google account in{' '}
                <Link to="/parent/accounts">Connected Accounts</Link> before changing
                events.
              </p>
            )}
            {writePermissionState === 'needs-authorization' && canEditCalendar && (
              <div className="calendar-write-consent">
                <ShieldCheck size={22} aria-hidden="true" />
                <div>
                  <b>Allow ParentsOS to update your calendar</b>
                  <p>
                    {authorizing
                      ? 'Finish in the Google window. Your event details stay here.'
                      : 'You need to allow this once before you can save events from here.'}
                  </p>
                </div>
                <button
                  className="button small-parent-button"
                  type="button"
                  disabled={authorizing || !selectedCalendar}
                  onClick={() => onAuthorizeWrite(values.connectionId)}
                >
                  {authorizing ? 'Waiting for Google…' : 'Allow'}
                </button>
              </div>
            )}
            {authorizationMessage && (
              <p className="parent-inline-notice" role="status">
                {authorizationMessage}
              </p>
            )}
            {errors.request && (
              <p className="parent-form-message is-error" role="alert">
                {errors.request}
              </p>
            )}
            <p className="calendar-event-capabilities">
              Timed events only. All-day events, recurrence, guests, and reminders aren’t
              supported yet.
            </p>
            <footer className="calendar-event-form-actions">
              <button
                className="account-action"
                type="button"
                onClick={onClose}
                disabled={busy}
              >
                Cancel
              </button>
              <button
                className="button small-parent-button"
                type="submit"
                disabled={
                  busy ||
                  authorizing ||
                  !['authorized', 'needs-authorization'].includes(writePermissionState) ||
                  !canEditCalendar
                }
              >
                {busy ? 'Saving…' : mode === 'create' ? 'Save' : 'Save changes'}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}

// No calendar message
export function CalendarEmptyState({ state }) {
  if (state === 'not-connected') {
    return (
      <div className="family-calendar-empty">
        <span className="empty-icon is-olive">
          <CalendarDays size={27} aria-hidden="true" />
        </span>
        <h3>No Google Calendar connected</h3>
        <p>Connect an account and choose which calendars to display.</p>
        <Link className="small-parent-button" to="/parent/accounts">
          Connect Google Calendar
        </Link>
      </div>
    )
  }
  if (state === 'reconnect-required') {
    return (
      <div className="family-calendar-empty">
        <span className="empty-icon is-olive">
          <CalendarDays size={27} aria-hidden="true" />
        </span>
        <h3>Reconnect Google Calendar</h3>
        <p>Your saved calendar connection needs attention before events can be shown.</p>
        <Link className="small-parent-button" to="/parent/accounts">
          Manage connected accounts
        </Link>
      </div>
    )
  }
  if (state === 'no-calendars') {
    return (
      <div className="family-calendar-empty">
        <span className="empty-icon is-olive">
          <CalendarDays size={27} aria-hidden="true" />
        </span>
        <h3>No calendars selected</h3>
        <p>Select at least one calendar to see its upcoming events here.</p>
        <Link className="small-parent-button" to="/parent/accounts">
          Choose calendars
        </Link>
      </div>
    )
  }
  return null
}

// Start again when a notification picks a day
export default function CalendarPage() {
  const location = useLocation()
  const pickedDay = location.state?.calendarDate
  return <FamilyCalendar key={pickedDay ? location.key : 'calendar'} />
}

// Calendar page
function FamilyCalendar() {
  const location = useLocation()
  const navigate = useNavigate()
  const linkedCalendarEvent = location.state?.dashboardCalendarEvent
  const [events, setEvents] = useState([])
  const [connections, setConnections] = useState([])
  const [calendarOptions, setCalendarOptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [selectedDate, setSelectedDate] = useState(
    () =>
      parseEventDate(linkedCalendarEvent) ||
      parseCalendarDate(location.state?.calendarDate) ||
      new Date(),
  )
  const [view, setView] = useState(() =>
    linkedCalendarEvent || location.state?.calendarDate ? 'day' : 'week',
  )
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [eventCursors, setEventCursors] = useState({})
  const [loadingMore, setLoadingMore] = useState(false)
  const [formState, setFormState] = useState(null)
  const [hiddenCalendars, setHiddenCalendars] = useState([])
  const [isNarrow, setIsNarrow] = useState(false)
  const [formErrors, setFormErrors] = useState({})
  const [savingEvent, setSavingEvent] = useState(false)
  const [eventPendingDeletion, setEventPendingDeletion] = useState(null)
  const [deletingEvent, setDeletingEvent] = useState(false)
  const [authorizingConnectionId, setAuthorizingConnectionId] = useState('')
  const [authorizationMessage, setAuthorizationMessage] = useState('')
  const [writeRequestId, setWriteRequestId] = useState('')
  const eventDialogCloseButton = useRef(null)
  const panel = useRef(null)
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

  // Use the list when there is little room
  useLayoutEffect(() => {
    const element = panel.current
    const checkWidth = () => setIsNarrow(element.clientWidth < 660)
    checkWidth()
    const observer = new ResizeObserver(checkWidth)
    observer.observe(element)
    return () => observer.disconnect()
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
        setEventCursors({})
        const range = getEventRange(selectedDate, view)
        eventRange.current = range
        calendarNames.current = {}
        const connected = allConnections.filter(
          (connection) => connection.status === 'connected',
        )
        const results = await Promise.allSettled(
          connected.map(async (connection) => {
            const [selectedIds, calendars] = await Promise.all([
              getSelectedCalendarIds(connection.id),
              listAvailableCalendars(connection.id),
            ])
            const names = new Map(
              calendars.map((calendar) => [calendar.id, calendar.summary]),
            )
            const calendarById = new Map(
              calendars.map((calendar) => [calendar.id, calendar]),
            )
            for (const [calendarId, name] of names)
              calendarNames.current[`${connection.id}:${calendarId}`] = name
            const selectedOptions = selectedIds.map((calendarId) => ({
              connectionId: connection.id,
              connection,
              calendarId,
              calendarName: names.get(calendarId) || calendarId,
              accessRole: calendarById.get(calendarId)?.accessRole,
            }))
            const calendarEvents = await Promise.all(
              selectedIds.map(async (calendarId) => {
                const page = await getCalendarEvents(connection.id, calendarId, {
                  maxResults: 100,
                  ...range,
                })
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
              }),
            )
            return { calendarOptions: selectedOptions, pages: calendarEvents.flat() }
          }),
        )
        if (!active) return
        const reconnectConnectionIds = new Set(
          results.flatMap((result, index) =>
            result.status === 'rejected' && result.reason?.status === 409
              ? [connected[index]?.id].filter(Boolean)
              : [],
          ),
        )
        if (reconnectConnectionIds.size) {
          setConnections((current) =>
            current.map((connection) =>
              reconnectConnectionIds.has(connection.id)
                ? { ...connection, status: 'reconnect_required', canWriteEvents: false }
                : connection,
            ),
          )
        }
        const fulfilled = results
          .filter((result) => result.status === 'fulfilled')
          .map((result) => result.value)
        const pages = fulfilled.flatMap((result) => result.pages)
        setCalendarOptions(fulfilled.flatMap((result) => result.calendarOptions))
        const cursors = Object.fromEntries(
          pages
            .filter((page) => page.nextPageToken)
            .map((page) => [page.key, page.nextPageToken]),
        )
        const loadedEvents = pages.flatMap((page) => page.events)
        loadedEvents.sort(
          (left, right) =>
            (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) -
            (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER),
        )
        setEvents(loadedEvents)
        setEventCursors(cursors)
        if (pendingDashboardEvent.current) {
          const match = findLinkedCalendarEvent(
            loadedEvents,
            pendingDashboardEvent.current,
          )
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
          showError('Calendar Events Could Not Be Loaded', message, {
            id: 'calendar-events-load-error',
          })
        }
      } catch (requestError) {
        if (!active) return
        const message = errorMessage(requestError)
        setError(message)
        showError('Calendar Events Could Not Be Loaded', message, {
          id: 'calendar-events-load-error',
        })
      } finally {
        if (active) setLoading(false)
      }
    }
    loadCalendarEvents()
    return () => {
      active = false
    }
  }, [attempt, location.pathname, navigate, selectedDate, view])

  // Allow calendar changes
  async function authorizeCalendarWrites(connectionId) {
    const connection = connections.find((item) => item.id === connectionId)
    const permissionState = getCalendarWritePermissionState(connection)
    if (permissionState === 'authorized') return true
    if (permissionState === 'reconnect-required') {
      setAuthorizationMessage(
        'Reconnect this Google Calendar account in Connected Accounts before continuing.',
      )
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
        return Boolean(
          currentConnections.find(
            (item) =>
              item.id === connectionId &&
              item.status === 'connected' &&
              item.canWriteEvents,
          ),
        )
      },
    })
    if (!flow.opened) {
      if (flow.reason === 'busy') {
        setAuthorizationMessage(
          'Another authorization window is already open. Finish or close it before starting another.',
        )
        return false
      }
      setAuthorizationMessage(
        'The authorization window was blocked. Allow pop-ups for ParentsOS and try again.',
      )
      return false
    }
    oauthPopup.current = flow
    setAuthorizingConnectionId(connectionId)
    setAuthorizationMessage('')
    try {
      const outcome = await flow.result
      if (!mounted.current || outcome.status === 'cancelled') return false

      const currentConnections = await listCalendarConnections()
      if (!mounted.current) return false
      setConnections(currentConnections)
      setCalendarOptions((current) =>
        current.map((option) => {
          const latest = currentConnections.find(
            (item) => item.id === option.connectionId,
          )
          return latest ? { ...option, connection: latest } : option
        }),
      )
      const updated = currentConnections.find((item) => item.id === connectionId)
      if (updated?.status === 'connected' && updated.canWriteEvents) {
        setAuthorizationMessage('All set. You can save your event now.')
        showSuccess('Calendar changes allowed', 'You can now add and edit events here.')
        return true
      }
      if (updated?.status === 'reconnect_required') {
        setAuthorizationMessage(
          'Reconnect this Google Calendar account in Connected Accounts before continuing.',
        )
        return false
      }
      if (outcome.status === 'failure') {
        const message = getOAuthCallbackFailureMessage('calendar', { code: outcome.code })
        setAuthorizationMessage(message)
        // Cancelling is a choice, not a problem, so the note on the page is enough.
        if (!outcome.code?.endsWith('_AUTHORIZATION_CANCELLED'))
          showError('Calendar changes not allowed yet', message)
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
      if (!popupClosed) showError('Calendar changes not allowed yet', message)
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

  // Ask in plain words before Google's own window opens.
  function askToAllowChanges(connectionId) {
    const connection = connections.find((item) => item.id === connectionId)
    if (getCalendarWritePermissionState(connection) === 'needs-authorization')
      setWriteRequestId(connectionId)
  }

  // Add event
  function openCreateForm(startAt) {
    const editable = calendarOptions.filter(
      (item) => !item.accessRole || ['writer', 'owner'].includes(item.accessRole),
    )
    const option =
      editable.find((item) => item.connection.canWriteEvents) ||
      editable[0] ||
      calendarOptions[0]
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
    const values = createCalendarEventFormValues({
      calendarId: option?.calendarId || '',
      timeZone: getBrowserTimeZone(),
      startAt: quickStart,
    })
    values.connectionId = option?.connectionId || ''
    setFormState({ mode: 'create', values, initialValues: { ...values }, event: null })
    setFormErrors({})
    setAuthorizationMessage('')
    if (editable.includes(option)) askToAllowChanges(option.connectionId)
  }

  // Edit event
  function openEditForm(event) {
    const values = createCalendarEventFormValues({
      event,
      timeZone: getBrowserTimeZone(),
    })
    values.connectionId = event.connectionId
    const initialValues = { ...values }
    setFormState({ mode: 'update', values, initialValues, event })
    setFormErrors({})
    setAuthorizationMessage('')
    setSelectedEvent(null)
  }

  // Save event
  async function submitEventForm(submitEvent) {
    submitEvent.preventDefault()
    if (!formState) return
    const { mode, values, initialValues, event } = formState
    const validation = validateCalendarEventForm(values, { mode, initialValues })
    setFormErrors(validation.errors)
    if (!validation.valid) return
    const option = calendarOptions.find(
      (item) =>
        item.connectionId === values.connectionId &&
        item.calendarId === values.calendarId,
    )
    if (!option?.connection.canWriteEvents) {
      if (option?.connection.status === 'connected')
        askToAllowChanges(values.connectionId)
      else
        setFormErrors({
          request: 'Reconnect this account in Connected Accounts before changing events.',
        })
      return
    }

    setSavingEvent(true)
    setAuthorizationMessage('')
    try {
      let savedEvent
      if (mode === 'create') {
        savedEvent = await createCalendarEvent(values.connectionId, validation.payload)
        showSuccess('Event created', 'Your calendar has been updated.')
      } else {
        savedEvent = await updateCalendarEvent(
          values.connectionId,
          event.id,
          validation.payload,
        )
        showSuccess('Event updated', 'Your calendar has been updated.')
      }
      setFormState(null)
      setSelectedEvent(null)
      // Make sure the saved event can be seen
      setHiddenCalendars((current) =>
        current.filter((key) => key !== getCalendarKey(values)),
      )
      const savedDate = parseEventDate(savedEvent) || parseEventDate(event)
      if (savedDate) {
        setSelectedDate(
          new Date(savedDate.getFullYear(), savedDate.getMonth(), savedDate.getDate()),
        )
        setView('day')
      }
      setAttempt((value) => value + 1)
    } catch (error) {
      const requestError = getCalendarApiErrorMessage(error)
      const details =
        error.details && typeof error.details === 'object' ? error.details : {}
      setFormErrors({ ...details, request: requestError })
      if (error.status === 409) {
        setConnections((current) =>
          current.map((connection) =>
            connection.id === values.connectionId
              ? { ...connection, status: 'reconnect_required', canWriteEvents: false }
              : connection,
          ),
        )
        setCalendarOptions((current) =>
          current.map((option) =>
            option.connectionId === values.connectionId
              ? {
                  ...option,
                  connection: {
                    ...option.connection,
                    status: 'reconnect_required',
                    canWriteEvents: false,
                  },
                }
              : option,
          ),
        )
      } else if (error.code === 'CALENDAR_WRITE_AUTHORIZATION_REQUIRED') {
        setConnections((current) =>
          current.map((connection) =>
            connection.id === values.connectionId
              ? { ...connection, canWriteEvents: false }
              : connection,
          ),
        )
        setCalendarOptions((current) =>
          current.map((option) =>
            option.connectionId === values.connectionId
              ? { ...option, connection: { ...option.connection, canWriteEvents: false } }
              : option,
          ),
        )
      }
    } finally {
      setSavingEvent(false)
    }
  }

  // Delete event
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
      setEvents((current) =>
        current.filter(
          (event) =>
            !(
              event.connectionId === eventPendingDeletion.connectionId &&
              event.calendarId === eventPendingDeletion.calendarId &&
              event.id === eventPendingDeletion.id
            ),
        ),
      )
      setEventPendingDeletion(null)
      setAttempt((value) => value + 1)
    } finally {
      setDeletingEvent(false)
    }
  }

  // Delete event error
  function handleEventDeletionError(error) {
    const message =
      error.code === 'CALENDAR_RECURRING_SERIES_DELETE_NOT_ALLOWED'
        ? 'This recurring series cannot be deleted here. Open an individual occurrence and delete that instead.'
        : getCalendarApiErrorMessage(error)
    showError('Event Could Not Be Deleted', message)
    if (error.code === 'CALENDAR_RECONNECT_REQUIRED' && eventPendingDeletion) {
      setConnections((current) =>
        current.map((connection) =>
          connection.id === eventPendingDeletion.connectionId
            ? { ...connection, status: 'reconnect_required', canWriteEvents: false }
            : connection,
        ),
      )
    }
  }

  // Load more events
  async function loadMoreEvents() {
    const cursorEntries = Object.entries(eventCursors)
    const range = eventRange.current
    if (!cursorEntries.length || !range || loadingMore) return
    setLoadingMore(true)
    setError('')
    const results = await Promise.allSettled(
      cursorEntries.map(async ([key, pageToken]) => {
        const [connectionId, calendarId] = key.split(':')
        const page = await getCalendarEvents(connectionId, calendarId, {
          maxResults: 100,
          pageToken,
          ...range,
        })
        return { key, page }
      }),
    )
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
      newEvents.push(
        ...page.events.map((event) => ({
          ...event,
          connectionId,
          accountEmail: connection?.email || '',
          connectionStatus: connection?.status,
          canWriteEvents: connection?.canWriteEvents,
          calendarId,
          calendarName: calendarNames.current[key] || calendarId,
          calendarAccessRole: calendarOptions.find(
            (option) =>
              option.connectionId === connectionId && option.calendarId === calendarId,
          )?.accessRole,
        })),
      )
    }
    setEventCursors(nextCursors)
    setEvents((current) => {
      const byId = new Map(
        current.map((event) => [
          `${event.connectionId}:${event.calendarId}:${event.id}`,
          event,
        ]),
      )
      for (const event of newEvents)
        byId.set(`${event.connectionId}:${event.calendarId}:${event.id}`, event)
      return [...byId.values()].sort(
        (left, right) =>
          (parseEventDate(left)?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (parseEventDate(right)?.getTime() ?? Number.MAX_SAFE_INTEGER),
      )
    })
    if (firstError) {
      const message = errorMessage(firstError)
      setError(message)
      showError('More Calendar Events Could Not Be Loaded', message, {
        id: 'calendar-events-more-error',
      })
    }
    setLoadingMore(false)
  }

  useEffect(() => {
    if (!selectedEvent) return undefined
    const previousFocus = document.activeElement
    const onKeyDown = (keyEvent) => {
      if (keyEvent.key === 'Escape' && !keyEvent.defaultPrevented) setSelectedEvent(null)
    }
    eventDialogCloseButton.current?.focus()
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previousFocus instanceof HTMLElement) previousFocus.focus()
    }
  }, [selectedEvent])

  const reconnectCount = connections.filter(
    (connection) => connection.status === 'reconnect_required',
  ).length
  const visibleDates = useMemo(
    () => getVisibleDates(selectedDate, view),
    [selectedDate, view],
  )
  const calendarState = getCalendarPageState(connections)
  const hasSelectedCalendars = calendarState === 'events'

  // Give each calendar a colour
  const calendars = useMemo(
    () =>
      calendarOptions.map((option, index) => {
        const sameName = calendarOptions.filter(
          (item) => item.calendarName === option.calendarName,
        )
        return {
          key: getCalendarKey(option),
          label:
            sameName.length > 1
              ? `${option.calendarName} (${option.connection.email})`
              : option.calendarName,
          colorIndex: index % CALENDAR_COLORS,
        }
      }),
    [calendarOptions],
  )

  // Leave out hidden calendars
  const shownEvents = useMemo(() => {
    const colors = new Map(calendars.map((item) => [item.key, item.colorIndex]))
    return events
      .filter((event) => !hiddenCalendars.includes(getCalendarKey(event)))
      .map((event) => ({ ...event, colorIndex: colors.get(getCalendarKey(event)) }))
  }, [calendars, events, hiddenCalendars])
  const someHidden = calendars.some((item) => hiddenCalendars.includes(item.key))

  // Events at the same time
  const showsHours = view === 'day' || view === 'week'
  const overlaps = useMemo(
    () => findOverlaps(showsHours ? shownEvents : [], visibleDates),
    [showsHours, shownEvents, visibleDates],
  )

  const visibleEventsCount = useMemo(() => {
    if (view === 'year') {
      const yearStart = new Date(selectedDate.getFullYear(), 0, 1)
      const nextYear = new Date(selectedDate.getFullYear() + 1, 0, 1)
      return shownEvents.filter((event) =>
        eventOccursWithinRange(event, yearStart, nextYear),
      ).length
    }
    return shownEvents.filter((event) =>
      visibleDates.some((date) => eventOccursOnDate(event, date)),
    ).length
  }, [shownEvents, selectedDate, view, visibleDates])

  // Next or previous
  function navigateDate(direction) {
    setSelectedDate((current) => moveCalendarDate(current, view, direction))
  }

  // Open a day
  function selectDay(date) {
    setSelectedDate(new Date(date.getFullYear(), date.getMonth(), date.getDate()))
    setView('day')
  }

  // Open a month
  function selectMonth(date) {
    setSelectedDate(new Date(date.getFullYear(), date.getMonth(), 1))
    setView('month')
  }

  // Show or hide a calendar
  function toggleCalendar(key) {
    setHiddenCalendars((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    )
  }

  // Refresh calendar
  function refreshCalendar() {
    setError('')
    setLoading(true)
    setAttempt((value) => value + 1)
  }

  return (
    <div className="parent-subpage family-calendar-page">
      <div className="parent-page-heading">
        <div>
          <h1>Family calendar</h1>
          <p>Upcoming events from your selected Google calendars.</p>
        </div>
      </div>
      <section
        ref={panel}
        className={`parent-panel family-calendar-panel ${isNarrow ? 'is-narrow' : ''}`}
        aria-label="Family calendar"
      >
        <CalendarToolbar
          heading={formatCalendarHeading(selectedDate, view)}
          view={view}
          loading={loading}
          onToday={() => setSelectedDate(new Date())}
          onMove={navigateDate}
          onChangeView={setView}
          onAddEvent={() => openCreateForm()}
          onRefresh={refreshCalendar}
        />
        <div className="calendar-info">
          <CalendarFilters
            calendars={calendars}
            hiddenKeys={hiddenCalendars}
            onToggle={toggleCalendar}
          />
          {!loading && <CalendarOverlapNotice days={overlaps.days} />}
        </div>

        {loading && (
          <div className="family-calendar-state" role="status">
            <span className="family-calendar-spinner" /> Loading events from your selected
            calendars…
          </div>
        )}
        {error && (
          <p className="parent-form-message is-error family-calendar-error" role="alert">
            {error}{' '}
            <button type="button" className="text-button" onClick={refreshCalendar}>
              Try again
            </button>
          </p>
        )}
        {!loading && reconnectCount > 0 && (
          <p className="parent-inline-notice" role="status">
            {reconnectCount} Calendar{' '}
            {reconnectCount === 1 ? 'connection needs' : 'connections need'} reconnecting.{' '}
            <Link to="/parent/accounts">Manage connected accounts</Link>.
          </p>
        )}
        {!loading && <CalendarEmptyState state={calendarState} />}
        {!loading && hasSelectedCalendars && (
          <>
            {view === 'week' && isNarrow ? (
              <CalendarWeekList
                dates={visibleDates}
                events={shownEvents}
                overlapKeys={overlaps.keys}
                onEventClick={setSelectedEvent}
                onCreateEvent={(date, minute) => openCreateForm({ date, minute })}
              />
            ) : showsHours ? (
              <CalendarTimeGrid
                dates={visibleDates}
                events={shownEvents}
                overlapKeys={overlaps.keys}
                onEventClick={setSelectedEvent}
                onSelectDate={selectDay}
                onCreateEvent={(date, minute) => openCreateForm({ date, minute })}
              />
            ) : view === 'month' && isNarrow ? (
              <CalendarSmallMonth
                key={getDateKey(selectedDate)}
                date={selectedDate}
                events={shownEvents}
                onEventClick={setSelectedEvent}
                onCreateEvent={(date, minute) => openCreateForm({ date, minute })}
              />
            ) : view === 'month' ? (
              <MonthView
                date={selectedDate}
                events={shownEvents}
                onEventClick={setSelectedEvent}
                onSelectDate={selectDay}
                onCreateEvent={(date, minute) => openCreateForm({ date, minute })}
              />
            ) : (
              <YearView
                date={selectedDate}
                selectedDate={selectedDate}
                events={shownEvents}
                onSelectDate={selectDay}
                onSelectMonth={selectMonth}
              />
            )}
            {visibleEventsCount === 0 && !error && (
              <p className="family-calendar-empty-range">
                No events to show for this {view}.
                {someHidden && ' Some calendars are hidden.'}
              </p>
            )}
          </>
        )}
        {!loading && Object.keys(eventCursors).length > 0 && (
          <button
            className="button small-parent-button calendar-load-more"
            type="button"
            disabled={loadingMore}
            onClick={loadMoreEvents}
          >
            {loadingMore ? 'Loading more events…' : 'Load more events'}
          </button>
        )}
        <p className="family-calendar-readonly-footer" id="calendar-readonly-message">
          You can add, edit and delete events here once you allow ParentsOS to update your
          calendar. ParentsOS never sends invitations, and a whole repeating series can’t
          be deleted here.
        </p>
      </section>
      {selectedEvent && (
        <CalendarEventDetails
          event={selectedEvent}
          canWriteEvents={Boolean(
            connections.find((connection) => connection.id === selectedEvent.connectionId)
              ?.canWriteEvents,
          )}
          canEditCalendar={
            !selectedEvent.calendarAccessRole ||
            ['writer', 'owner'].includes(selectedEvent.calendarAccessRole)
          }
          authorizing={authorizingConnectionId === selectedEvent.connectionId}
          onClose={() => setSelectedEvent(null)}
          closeButtonRef={eventDialogCloseButton}
          onEdit={() => openEditForm(selectedEvent)}
          onDelete={() => {
            setEventPendingDeletion(selectedEvent)
            setSelectedEvent(null)
          }}
          onAuthorizeWrite={() => askToAllowChanges(selectedEvent.connectionId)}
        />
      )}
      <CalendarEventFormDialog
        formState={formState}
        calendarOptions={calendarOptions}
        errors={formErrors}
        busy={savingEvent}
        authorizing={Boolean(authorizingConnectionId)}
        authorizationMessage={authorizationMessage}
        onChange={(values) => {
          setFormState((current) => (current ? { ...current, values } : current))
          setFormErrors((current) => {
            const next = { ...current, request: '', form: '' }
            for (const field of [
              'calendarId',
              'title',
              'start',
              'end',
              'timeZone',
              'description',
              'location',
            ]) {
              if (formState?.values[field] !== values[field]) delete next[field]
            }
            return next
          })
        }}
        onSubmit={submitEventForm}
        onClose={() => {
          if (!savingEvent) {
            setFormState(null)
            setFormErrors({})
          }
        }}
        onAuthorizeWrite={askToAllowChanges}
      />
      <ConfirmDialog
        className="parent-glass-dialog connect-details-dialog"
        open={Boolean(writeRequestId)}
        onOpenChange={(open) => {
          if (!open) setWriteRequestId('')
        }}
        title={connectionDetails.calendarChanges.title}
        description={connectionDetails.calendarChanges.description}
        confirmText="Allow"
        cancelText="Not now"
        footnote="Next, Google opens a small window. Choose the same account and approve."
        onConfirm={() => {
          authorizeCalendarWrites(writeRequestId)
        }}
      >
        <ConnectDetails details={connectionDetails.calendarChanges} />
      </ConfirmDialog>
      <ConfirmDialog
        className="parent-glass-dialog"
        open={Boolean(eventPendingDeletion)}
        onOpenChange={(open) => {
          if (!open && !deletingEvent) setEventPendingDeletion(null)
        }}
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
  )
}
