import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Clock3, RefreshCw } from 'lucide-react'
import { getCalendarEvents, getSelectedCalendarIds, listAvailableCalendars, listCalendarConnections } from '../services/calendarService'
import { showError } from '../../../components/ui/notifications/toastService'

function eventStartValue(event) {
  return event.start?.dateTime || event.start?.date || ''
}

function parseEventDate(value) {
  if (!value) return null
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function formatEventTime(event) {
  if (event.start?.date) return 'All day'
  const start = parseEventDate(event.start?.dateTime)
  if (!start) return 'Time unavailable'
  const format = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: event.start?.timeZone || undefined })
  const startText = format.format(start)
  const end = parseEventDate(event.end?.dateTime)
  return end ? `${startText} – ${format.format(end)}` : startText
}

function eventDateParts(event) {
  const date = parseEventDate(eventStartValue(event))
  if (!date) return { day: '—', month: '—' }
  return {
    day: new Intl.DateTimeFormat(undefined, { day: '2-digit', timeZone: event.start?.timeZone || undefined }).format(date),
    month: new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: event.start?.timeZone || undefined }).format(date).toUpperCase(),
  }
}

function errorMessage(error) {
  if (error.status === 401) return 'Your session has expired. Sign in again to load calendar events.'
  if (error.status === 404) return 'A selected calendar or connection is no longer available. Review Connected Accounts.'
  if (error.status === 409) return 'A Calendar connection needs to be reconnected before its events can be loaded.'
  if (error.status === 502) return 'Google Calendar could not be reached. Try again shortly.'
  if (error.status === 503) return 'Google Calendar is not configured on the backend.'
  return error.message || 'Calendar events could not be loaded.'
}

export default function CalendarPage() {
  const [events, setEvents] = useState([])
  const [connections, setConnections] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    async function loadCalendarEvents() {
      try {
        const allConnections = await listCalendarConnections()
        if (!active) return
        setConnections(allConnections)
        setEvents([])
        const connected = allConnections.filter((connection) => connection.status === 'connected')
        const results = await Promise.allSettled(connected.map(async (connection) => {
          const [selectedIds, calendars] = await Promise.all([
            getSelectedCalendarIds(connection.id),
            listAvailableCalendars(connection.id),
          ])
          const names = new Map(calendars.map((calendar) => [calendar.id, calendar.summary]))
          const calendarEvents = await Promise.all(selectedIds.map(async (calendarId) => {
            const items = await getCalendarEvents(connection.id, calendarId, 10)
            return items.map((event) => ({
              ...event,
              connectionId: connection.id,
              accountEmail: connection.email,
              calendarId,
              calendarName: names.get(calendarId) || calendarId,
            }))
          }))
          return calendarEvents.flat()
        }))
        if (!active) return
        const fulfilled = results.filter((result) => result.status === 'fulfilled').flatMap((result) => result.value)
        fulfilled.sort((left, right) => {
          const leftDate = parseEventDate(eventStartValue(left))?.getTime() ?? Number.MAX_SAFE_INTEGER
          const rightDate = parseEventDate(eventStartValue(right))?.getTime() ?? Number.MAX_SAFE_INTEGER
          return leftDate - rightDate
        })
        setEvents(fulfilled)
        const rejected = results.find((result) => result.status === 'rejected')
        if (rejected) throw rejected.reason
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
  }, [attempt])

  const selectedCount = connections.reduce((count, connection) => count + (connection.selectedCalendarIds?.length || 0), 0)
  const connectedCount = connections.filter((connection) => connection.status === 'connected').length
  const reconnectCount = connections.filter((connection) => connection.status === 'reconnect_required').length
  return <div className="parent-subpage">
    <div className="parent-page-heading"><div><p className="parent-eyebrow">ONE HOUSEHOLD, ONE VIEW</p><h1>Family calendar</h1><p>Upcoming events from the Google calendars you selected. Calendar access is read-only.</p></div><span className="sample-pill">REAL-TIME CALENDAR EVENTS</span></div>
    <section className="parent-panel calendar-page-panel">
      <div className="calendar-month-heading"><span><CalendarDays size={20} /> Upcoming <b>{selectedCount} selected {selectedCount === 1 ? 'calendar' : 'calendars'}</b></span><button type="button" className="account-action" onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1) }} disabled={loading}><RefreshCw size={13} /> Refresh</button></div>
      {loading && <p className="parent-inline-notice" role="status">Loading upcoming events from your selected calendars…</p>}
      {error && <p className="parent-form-message is-error" role="alert">{error} <button type="button" className="text-button" onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1) }}>Try again</button></p>}
      {!loading && reconnectCount > 0 && <p className="parent-inline-notice" role="status">{reconnectCount} Calendar {reconnectCount === 1 ? 'connection needs' : 'connections need'} reconnecting. <Link to="/parent/accounts">Manage connected accounts</Link>.</p>}
      {!loading && connections.length === 0 && <div className="calendar-empty-state"><p>No Google Calendar accounts are connected.</p><Link className="summary-link" to="/parent/accounts">Connect an account <CalendarDays size={14} /></Link></div>}
      {!loading && connections.length > 0 && selectedCount === 0 && <div className="calendar-empty-state"><p>No calendars are selected yet.</p><Link className="summary-link" to="/parent/accounts">Choose calendars <CalendarDays size={14} /></Link></div>}
      {!loading && selectedCount > 0 && reconnectCount === 0 && events.length === 0 && !error && <div className="calendar-empty-state"><p>No upcoming events were returned from your selected calendars.</p><small>ParentSOS reads up to 10 upcoming events per selected calendar.</small></div>}
      {events.length > 0 && <div className="calendar-event-list">{events.map((event) => {
        const { day, month } = eventDateParts(event)
        return <article className="calendar-page-event" key={`${event.connectionId}:${event.calendarId}:${event.id}`}>
          <div className="calendar-day-tile teal"><b>{day}</b><small>{month}</small></div>
          <div className="calendar-page-event-main"><div>
            <h2>{event.summary || 'Untitled calendar event'}</h2>
            <p><Clock3 size={14} /> {formatEventTime(event)}</p>
            <p><CalendarDays size={14} /> {event.calendarName} · {event.accountEmail}</p>
          </div><span className="calendar-source-status teal"><CalendarDays size={14} /> {event.status || 'Upcoming'}</span></div>
        </article>
      })}</div>}
      <p className="demo-footnote">Events are read from your selected Google calendars. ParentSOS cannot add, edit, delete, or synchronize calendar events.</p>
      {connectedCount === 0 && reconnectCount > 0 && <p className="demo-footnote">Reconnect a calendar account to load its events.</p>}
    </section>
  </div>
}
