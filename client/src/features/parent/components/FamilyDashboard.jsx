// Dashboard after setup
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  CalendarX2,
  CheckCircle2,
  Clock3,
  House,
  Link2,
  Mail,
  MailPlus,
  Sparkles,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import { listFamilyMembers } from '../services/familyMemberService'
import { getHouseholdInvitationStatus } from '../services/invitationService'
import { getMemberInitials } from '../services/dashboardPresentation'
import {
  describeConnections,
  describeSummary,
  getCoParentState,
} from '../services/dashboardSetup'
import {
  describeEventTime,
  describeNextEvent,
  getFamilyPeople,
  getNextEvent,
  getWeekDays,
} from '../services/familyDashboard'
import './FamilyDashboard.css'

const attentionIcons = {
  clash: CalendarX2,
  senders: Mail,
  calendars: CalendarDays,
  invitation: UserPlus,
}
const attentionColours = { clash: ' is-warning', invitation: ' is-yellow' }

// Words when the list is empty
function describeEmpty({ checking, failed, lostCount }) {
  if (checking) return 'Checking your calendar…'
  if (failed) return 'We couldn’t check your whole calendar'
  return lostCount ? 'Nothing else to do right now' : 'Nothing to do right now'
}
const visibleEventsPerDay = 2
const calendarKey = (event) => `${event.connectionId}:${event.calendarId}`

// Needs your attention
export function NeedsAttention({ attention }) {
  const { items, checking, failed } = attention
  const EmptyIcon = checking || failed ? CalendarDays : CheckCircle2
  return (
    <section className="fd-card fd-attention" aria-labelledby="fd-attention-title">
      <header>
        <h2 id="fd-attention-title">Needs your attention</h2>
        {items.length > 0 && (
          <span className="fd-count" aria-label={`${items.length} to look at`}>
            {items.length}
          </span>
        )}
      </header>
      {items.length === 0 ? (
        <div className="fd-all-clear">
          <span className={`fd-icon${checking || failed ? '' : ' is-olive'}`}>
            <EmptyIcon size={24} aria-hidden="true" />
          </span>
          <div>
            <b>{describeEmpty(attention)}</b>
            <p>Forms, fees and schedule clashes will show up here.</p>
          </div>
          <Link className="fd-button" to="/parent/actions">
            See an example
          </Link>
        </div>
      ) : (
        <ul>
          {items.map(({ id, kind = id, title, detail, to, state, action }) => {
            const Icon = attentionIcons[kind]
            return (
              <li key={id}>
                <span className={`fd-icon${attentionColours[kind] || ''}`}>
                  <Icon size={22} aria-hidden="true" />
                </span>
                <div>
                  <b>{title}</b>
                  <p>{detail}</p>
                </div>
                <Link className="fd-button" to={to} state={state}>
                  {action}
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

// Words when there is no next event
const nextUpWords = {
  loading: 'Checking your calendar…',
  error: 'Your calendar could not load',
  'no-calendars': 'No calendars chosen yet',
}

// Next event
export function NextUp({ calendar }) {
  const event = calendar.status === 'events' ? getNextEvent(calendar.events) : null
  return (
    <section className="fd-next" aria-labelledby="fd-next-title">
      <h2 id="fd-next-title">Next up</h2>
      {event ? (
        <>
          <b className="fd-next-event">{event.summary?.trim() || 'Untitled event'}</b>
          <p>
            <Clock3 size={18} aria-hidden="true" /> {describeNextEvent(event)}
          </p>
        </>
      ) : (
        <>
          <b className="fd-next-event">
            {nextUpWords[calendar.status] || 'Nothing planned'}
          </b>
          {calendar.status === 'no-events' && <p>Your next seven days look clear.</p>}
        </>
      )}
      <Link
        to="/parent/calendar"
        state={event ? { dashboardCalendarEvent: event } : undefined}
      >
        Open calendar
      </Link>
    </section>
  )
}

// Next seven days
export function WeekAhead({ calendar, onRetry }) {
  const calendars = [...new Set((calendar.events || []).map(calendarKey))]
  const days = getWeekDays(calendar.status === 'events' ? calendar.events : [])
  return (
    <section className="fd-card fd-week" aria-labelledby="fd-week-title">
      <header>
        <h2 id="fd-week-title">Your next seven days</h2>
        <Link className="fd-link" to="/parent/calendar">
          My Calendar <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      {calendar.status === 'error' ? (
        <p className="fd-note" role="alert">
          Your calendar could not load.{' '}
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </p>
      ) : (
        <ol aria-busy={calendar.status === 'loading'}>
          {days.map(({ key, date, isToday, events }) => (
            <li
              className={`${isToday ? 'is-today' : ''}${events.length ? '' : ' is-free'}`}
              key={key}
            >
              <time dateTime={date.toISOString().slice(0, 10)}>
                <span>
                  {isToday
                    ? 'Today'
                    : new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(
                        date,
                      )}
                </span>
                <b>{date.getDate()}</b>
              </time>
              <div>
                {events.slice(0, visibleEventsPerDay).map((event) => (
                  <Link
                    className={`fd-event is-tone-${calendars.indexOf(calendarKey(event)) % 3}`}
                    to="/parent/calendar"
                    state={{ dashboardCalendarEvent: event }}
                    title={event.summary}
                    key={`${event.connectionId}:${event.calendarId}:${event.id}`}
                  >
                    <b>{event.summary?.trim() || 'Untitled event'}</b>
                    <small>{describeEventTime(event)}</small>
                  </Link>
                ))}
                {events.length > visibleEventsPerDay && (
                  <Link className="fd-more" to="/parent/calendar">
                    +{events.length - visibleEventsPerDay} more
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {calendar.status === 'events' && calendar.hasMore && (
        <p className="fd-note">
          Some events may be missing here. Open My Calendar to see them all.
        </p>
      )}
    </section>
  )
}

// Family members
export function FamilyPeople({ people, canInvite }) {
  return (
    <section className="fd-card fd-people" aria-labelledby="fd-people-title">
      <header>
        <h2 id="fd-people-title">My family</h2>
        <Link className="fd-link" to="/parent/family">
          Manage <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <ul>
        {people.slice(0, 6).map(({ id, name, detail }, index) => (
          <li key={id}>
            <span className={`fd-avatar is-tone-${index % 4}`} aria-hidden="true">
              {getMemberInitials(name)}
            </span>
            <b>{name}</b>
            <small>{detail}</small>
          </li>
        ))}
        {canInvite && (
          <li>
            <Link className="fd-invite" to="/parent/family">
              <span className="fd-avatar" aria-hidden="true">
                <UserPlus size={20} />
              </span>
              <b>Invite</b>
              <small>Co-parent</small>
            </Link>
          </li>
        )}
      </ul>
      {people.length > 6 && (
        <p className="fd-note">And {people.length - 6} more in My Family.</p>
      )}
    </section>
  )
}

// Family emails
export function FamilyEmails({ gmail }) {
  const sources = (gmail.selectedSenderCount ?? 0) + (gmail.selectedLabelCount ?? 0)
  return (
    <section className="fd-card fd-tile" aria-labelledby="fd-emails-title">
      <header>
        <h2 id="fd-emails-title">Family emails</h2>
        <Link className="fd-link" to="/parent/accounts">
          {sources ? 'Change' : 'Choose'} <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <div className="fd-tile-body">
        <span className="fd-icon is-terracotta">
          <Mail size={22} aria-hidden="true" />
        </span>
        <div>
          <b>{sources ? 'Your Gmail choices are saved' : 'Nobody chosen yet'}</b>
          <p>
            {sources
              ? 'New messages for your family will show up here.'
              : 'Pick your school, coach or anyone who sends family information.'}
          </p>
        </div>
      </div>
    </section>
  )
}

// Summary time
export function FamilySummary({ preferences }) {
  return (
    <section className="fd-card fd-tile" aria-labelledby="fd-summary-title">
      <header>
        <h2 id="fd-summary-title">Family summary</h2>
        <Link className="fd-link" to="/parent/preferences">
          Change <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </header>
      <div className="fd-tile-body">
        <span className="fd-icon is-yellow">
          <Sparkles size={22} aria-hidden="true" />
        </span>
        <div>
          <b>
            {preferences.enabled === false ? 'Turned off' : describeSummary(preferences)}
          </b>
          <p>
            {preferences.deliverySchedulingActive
              ? 'Your past summaries will be kept here.'
              : 'Your time is saved. Summary emails are coming soon.'}
          </p>
        </div>
      </div>
    </section>
  )
}

// Accounts not connected yet
export function AddWhenReady({ dashboard }) {
  const items = [
    !dashboard.gmail.connectedAccountCount &&
      !dashboard.gmail.reconnectRequiredCount && [
        MailPlus,
        'Connect Gmail',
        '/parent/accounts',
      ],
    !dashboard.calendar.connectedAccountCount &&
      !dashboard.calendar.reconnectRequiredCount && [
        CalendarPlus,
        'Connect Google Calendar',
        '/parent/accounts',
      ],
    !dashboard.household?.id && [House, 'Set up your household', '/parent/family'],
  ].filter(Boolean)
  if (!items.length) return null
  return (
    <section className="fd-card fd-add" aria-labelledby="fd-add-title">
      <h2 id="fd-add-title">Add when you’re ready</h2>
      <div>
        {items.map(([Icon, label, to]) => (
          <Link className="fd-button" to={to} key={label}>
            <Icon size={18} aria-hidden="true" /> {label}
          </Link>
        ))}
      </div>
    </section>
  )
}

// Setup links
export function YourSetup({ dashboard }) {
  const connected =
    dashboard.gmail.connectedAccountCount + dashboard.calendar.connectedAccountCount
  const rows = [
    [
      UsersRound,
      'Household',
      dashboard.household?.name ||
        (dashboard.household?.id ? 'Your family' : 'Not set up yet'),
      '/parent/family',
      dashboard.household?.id,
    ],
    [Link2, 'Connected', describeConnections(dashboard), '/parent/accounts', connected],
    [
      Clock3,
      'Summaries',
      describeSummary(dashboard.summaryPreferences),
      '/parent/preferences',
      dashboard.summaryPreferences.configured,
    ],
  ]
  return (
    <section className="fd-card fd-setup" aria-labelledby="fd-setup-title">
      <h2 id="fd-setup-title">Your setup</h2>
      <ul>
        {rows.map(([Icon, label, value, to, isSet]) => (
          <li key={label}>
            <Icon size={18} aria-hidden="true" />
            <span>
              {label}: <b>{value}</b>
            </span>
            <Link to={to} aria-label={`${isSet ? 'Edit' : 'Add'} ${label.toLowerCase()}`}>
              {isSet ? 'Edit' : 'Add'}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

// All dashboard cards
export function FamilyDashboard({
  dashboard,
  presentation,
  attention,
  calendar,
  onRetryCalendar,
}) {
  const householdId = dashboard.household?.id
  const coParentState = getCoParentState(dashboard.household)
  const isOwner = dashboard.household?.role === 'owner'
  const hasCalendar = dashboard.calendar.connectedAccountCount > 0
  const hasGmail = dashboard.gmail.connectedAccountCount > 0
  const [members, setMembers] = useState([])
  const [coParentUser, setCoParentUser] = useState(null)

  useEffect(() => {
    if (!householdId) return undefined
    let active = true
    // If this fails, the card still shows the parents, and My Family explains the problem.
    listFamilyMembers()
      .then((result) => {
        if (active) setMembers(result)
      })
      .catch(() => {})
    if (isOwner && coParentState === 'joined') {
      getHouseholdInvitationStatus()
        .then((result) => {
          if (active) setCoParentUser(result.coParent?.user || null)
        })
        .catch(() => {})
    }
    return () => {
      active = false
    }
  }, [householdId, isOwner, coParentState])

  return (
    <div className="fd">
      <div className={`fd-top${hasCalendar ? '' : ' is-single'}`}>
        <NeedsAttention attention={attention} />
        {hasCalendar && <NextUp calendar={calendar} />}
      </div>
      {hasCalendar && <WeekAhead calendar={calendar} onRetry={onRetryCalendar} />}
      <div className="fd-tiles">
        {householdId && (
          <FamilyPeople
            people={getFamilyPeople(dashboard, presentation, members, coParentUser)}
            canInvite={isOwner && coParentState === 'none'}
          />
        )}
        {hasGmail && <FamilyEmails gmail={dashboard.gmail} />}
        <FamilySummary preferences={dashboard.summaryPreferences} />
      </div>
      <AddWhenReady dashboard={dashboard} />
      <YourSetup dashboard={dashboard} />
    </div>
  )
}
