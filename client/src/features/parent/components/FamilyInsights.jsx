// Family insights
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  CheckSquare,
  CircleAlert,
  Clock3,
  House,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { FamilyInsightsEvent } from './FamilyInsightsEvent'
import { loadFamilyInsightsCalendar } from '../services/familyInsightsCalendar'
import {
  getFamilyInsightsActions,
  getFamilyInsightsMetrics,
  getFamilyInsightsSummary,
} from '../services/familyInsightsPresentation'
import './FamilyInsights.css'

const initialCalendarState = {
  status: 'loading',
  events: [],
  hasMore: false,
}

// Calendar message
function CalendarStateMessage({ calendarState, onRetry }) {
  switch (calendarState.status) {
    case 'loading':
      return (
        <p className="family-insights-empty" role="status">
          Checking your selected calendars…
        </p>
      )
    case 'not-connected':
      return (
        <p className="family-insights-empty">
          Connect a Google Calendar to see upcoming dates here.
        </p>
      )
    case 'reconnect-required':
      return (
        <p className="family-insights-empty">
          Reconnect Google Calendar to refresh upcoming dates.
        </p>
      )
    case 'no-calendars':
      return (
        <p className="family-insights-empty">
          Choose a calendar to include its events in this snapshot.
        </p>
      )
    case 'error':
      return (
        <div className="family-insights-error" role="alert">
          <p>
            {calendarState.message || 'Calendar events could not be loaded right now.'}
          </p>
          <button className="text-button" type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      )
    case 'no-events':
      return (
        <p className="family-insights-empty">
          No events are scheduled in your selected calendars during the next seven days.
        </p>
      )
    default:
      return null
  }
}

const metricIcons = {
  events: CalendarDays,
  family: UsersRound,
  tasks: CheckSquare,
}

const actionIcons = {
  household: House,
  family: UsersRound,
  calendar: CalendarDays,
}

// Insights card
export function FamilyInsightsPanel({ dashboard, calendarState, onRetry }) {
  const summary = getFamilyInsightsSummary(dashboard, calendarState)
  const metrics = getFamilyInsightsMetrics(dashboard, calendarState)
  const actions = getFamilyInsightsActions(dashboard, calendarState)
  const events = calendarState.status === 'events' ? calendarState.events.slice(0, 4) : []
  const householdName = dashboard?.household?.name?.trim()
  const insightsTitle = householdName
    ? `${householdName.replace(/\s+family$/i, '')} Family Insights`
    : 'Family Insights'

  return (
    <section
      className="parent-panel family-insights"
      aria-labelledby="family-insights-title"
    >
      <header className="family-insights-header">
        <span className="family-insights-mark" aria-hidden="true">
          <Sparkles size={20} />
        </span>
        <div className="family-insights-heading">
          <p className="parent-eyebrow">YOUR FAMILY, AT A GLANCE</p>
          <h2 id="family-insights-title">{insightsTitle}</h2>
          <p>A clearer picture of what matters to your family.</p>
        </div>
        <span className="family-insights-live">
          <i aria-hidden="true" />
          Live snapshot
        </span>
      </header>

      <div className="family-insights-main">
        <section
          className="family-insights-summary"
          aria-labelledby="family-insights-summary-title"
        >
          <div className="family-insights-summary-heading">
            <div>
              <p className="family-insights-kicker">WEEKLY SUMMARY</p>
              <h3 id="family-insights-summary-title">The next seven days</h3>
            </div>
            <span className="family-insights-calendar-mark" aria-hidden="true">
              <Clock3 size={17} />
            </span>
          </div>
          <p className="family-insights-summary-copy">{summary}</p>
          <div className="family-insights-metrics" aria-label="Family insight overview">
            {metrics.map((metric) => {
              const Icon = metricIcons[metric.id] || CircleAlert
              return (
                <article
                  className={`family-insights-metric family-insights-metric--${metric.id}`}
                  key={metric.id}
                >
                  <span className="family-insights-metric-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  <span className="family-insights-metric-copy">
                    <small>{metric.label}</small>
                    <b>{metric.value}</b>
                    <span>{metric.detail}</span>
                  </span>
                </article>
              )
            })}
          </div>
        </section>

        <section
          className="family-insights-reminders"
          aria-labelledby="family-insights-reminders-title"
        >
          <div className="family-insights-section-heading">
            <div>
              <p className="family-insights-kicker">IMPORTANT DATES</p>
              <h3 id="family-insights-reminders-title">Calendar reminders</h3>
            </div>
            <Link to="/parent/calendar" aria-label="Open family calendar">
              <ArrowRight size={17} />
            </Link>
          </div>
          {calendarState.status === 'events' ? (
            <>
              {calendarState.message && (
                <p className="family-insights-partial" role="status">
                  {calendarState.message}
                </p>
              )}
              <ul className="family-insights-event-list">
                {events.map((event) => (
                  <FamilyInsightsEvent
                    key={`${event.connectionId}:${event.calendarId}:${event.id}`}
                    event={event}
                  />
                ))}
              </ul>
              {(calendarState.hasMore || calendarState.events.length > events.length) && (
                <p className="family-insights-more">
                  Showing the next {events.length} events. Open Calendar to see more.
                </p>
              )}
            </>
          ) : (
            <CalendarStateMessage calendarState={calendarState} onRetry={onRetry} />
          )}
        </section>
      </div>

      <section
        className="family-insights-actions"
        aria-labelledby="family-insights-actions-title"
      >
        <div className="family-insights-section-heading">
          <div>
            <p className="family-insights-kicker">A FEW IDEAS</p>
            <h3 id="family-insights-actions-title">Suggested next steps</h3>
          </div>
        </div>
        <div className="family-insights-action-list">
          {actions.map((action) => {
            const Icon = actionIcons[action.icon] || ArrowRight
            return (
              <Link className="family-insights-action" to={action.to} key={action.title}>
                <span className="family-insights-action-icon" aria-hidden="true">
                  <Icon size={17} />
                </span>
                <span>
                  <b>{action.title}</b>
                  <small>{action.detail}</small>
                </span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            )
          })}
        </div>
      </section>

      <p className="family-insights-data-note">
        This snapshot uses your household profile and selected Google Calendar data.
        Shared task data and document analysis are not available in this version.
      </p>
    </section>
  )
}

// Load the insights
export default function FamilyInsights({ dashboard, refreshKey = 0 }) {
  const [attempt, setAttempt] = useState(0)
  const [loadedCalendarState, setLoadedCalendarState] = useState({
    requestKey: '',
    result: initialCalendarState,
  })
  const requestKey = `${refreshKey}:${attempt}`

  useEffect(() => {
    let active = true
    loadFamilyInsightsCalendar().then((result) => {
      if (active) setLoadedCalendarState({ requestKey, result })
    })
    return () => {
      active = false
    }
  }, [requestKey])

  const calendarState =
    loadedCalendarState.requestKey === requestKey
      ? loadedCalendarState.result
      : initialCalendarState

  return (
    <FamilyInsightsPanel
      dashboard={dashboard}
      calendarState={calendarState}
      onRetry={() => setAttempt((value) => value + 1)}
    />
  )
}
