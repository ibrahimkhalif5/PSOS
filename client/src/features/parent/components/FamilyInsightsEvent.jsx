// One event in family insights
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  formatFamilyInsightsEventDate,
  formatFamilyInsightsEventTime,
} from '../services/familyInsightsPresentation'

export function FamilyInsightsEvent({ event }) {
  const title = event.summary?.trim() || 'Untitled calendar event'

  return (
    <li className="family-insights-event">
      <Link
        to="/parent/calendar"
        state={{ dashboardCalendarEvent: event }}
        className="family-insights-event-link"
        aria-label={`Open ${title} in Calendar`}
      >
        <span className="family-insights-event-date" aria-hidden="true">
          <b>{formatFamilyInsightsEventDate(event)}</b>
          <small>{formatFamilyInsightsEventTime(event)}</small>
        </span>
        <span className="family-insights-event-copy">
          <b>{title}</b>
          <small>
            {event.accountEmail
              ? `Calendar account: ${event.accountEmail}`
              : 'Selected calendar'}
          </small>
        </span>
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </li>
  )
}
