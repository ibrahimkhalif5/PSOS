// Setup steps for new parents
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Check,
  Mail,
  Minus,
  PartyPopper,
  Plus,
  UserPlus,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { MicrosoftLogo } from '../../../components/common/MicrosoftLogo'
import { createHousehold } from '../services/householdService'
import {
  createHouseholdInvitation,
  getHouseholdInvitationStatus,
} from '../services/invitationService'
import { createHouseholdInvitationUnlessSelf } from '../services/householdInvitationValidation'
import { getGmailAuthorizationUrl, listGmailConnections } from '../services/gmailService'
import {
  getCalendarAuthorizationUrl,
  listCalendarConnections,
} from '../services/calendarService'
import {
  getSummaryPreferences,
  saveSummaryPreferences,
} from '../services/summaryPreferencesService'
import { connectionDetails, getCheckingLimit } from '../services/connectionSetup'
import { describeConnectionError } from '../services/connectionErrors'
import { showMicrosoftComingSoon } from '../services/microsoftConnections'
import {
  getOAuthCallbackFailureMessage,
  getOAuthPopupClosedMessage,
} from '../services/oauthMessages'
import { launchOAuthPopup } from '../services/oauthPopup'
import {
  describeFirstSummary,
  getCoParentState,
  getFollowUpQuestions,
  getProgressLabel,
  getSetupState,
  setupSteps,
  weekdays,
} from '../services/dashboardSetup'
import { CalendarSetup } from './CalendarSetup'
import { ConnectDetails } from './ConnectDetails'
import { GmailSetup } from './GmailSetup'
import './SetupGuide.css'

const stepNames = {
  household: 'Your household',
  email: 'Connect your email',
  calendar: 'Connect your calendar',
  summary: 'Your family summary',
}

const connectSteps = {
  email: {
    provider: 'gmail',
    icon: Mail,
    google: 'Gmail',
    microsoft: 'Outlook',
    text: 'Connect the email where school, activity and appointment messages land. You choose which messages ParentsOS reads, and you can disconnect anytime.',
    list: listGmailConnections,
    getUrl: getGmailAuthorizationUrl,
  },
  calendar: {
    provider: 'calendar',
    icon: CalendarDays,
    google: 'Google Calendar',
    microsoft: 'Outlook Calendar',
    text: 'Pick the calendars you’d like included. Nothing changes on your calendar until you confirm.',
    list: listCalendarConnections,
    getUrl: getCalendarAuthorizationUrl,
  },
}

function describeSaveError(error, fallback) {
  if (error.code === 'HOUSEHOLD_INVITATION_CONFLICT')
    return 'Your household already has an invitation or a co-parent. You can check it in My Family.'
  if (error.status === 401) return 'Your session has ended. Sign in again to continue.'
  const details =
    error.details && typeof error.details === 'object'
      ? Object.values(error.details)
          .filter((value) => typeof value === 'string')
          .join(' ')
      : ''
  return details || fallback
}

// Extra questions
function FollowUpQuestions({ questions, onDone }) {
  const [answers, setAnswers] = useState({})
  return (
    <div className="setup-follow-up">
      <p className="setup-follow-up-title">
        <Sparkles size={18} aria-hidden="true" /> Thanks!{' '}
        {questions.length === 1 ? 'One quick question.' : 'Two quick questions.'}
      </p>
      {questions.map((question) => (
        <fieldset key={question}>
          <legend>{question}</legend>
          <div className="setup-choice-row">
            {['Yes', 'No', 'Skip'].map((answer) => (
              <button
                type="button"
                key={answer}
                aria-pressed={answers[question] === answer}
                onClick={() =>
                  setAnswers((current) => ({ ...current, [question]: answer }))
                }
              >
                {answer}
              </button>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="setup-actions">
        <button className="button" type="button" onClick={onDone}>
          Continue <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

// Always shown, so a parent can see where the co-parent invitation stands.
export function CoParentInvite({ household, invite, onInvite, email, onEmail, busy }) {
  const state = getCoParentState(household)
  const isOwner = !household?.id || household.role === 'owner'
  const [details, setDetails] = useState(null)

  useEffect(() => {
    if (!isOwner || state === 'none') return undefined
    let active = true
    // Without the name or email, the plain status below is still correct.
    getHouseholdInvitationStatus()
      .then((result) => {
        if (active) setDetails(result)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [isOwner, state])

  const joinedUser =
    details?.coParent?.status === 'accepted' ? details.coParent.user : null
  const invitedEmail = details?.invitations?.find(
    (item) => item.status === 'pending',
  )?.email
  const joinedName =
    joinedUser && [joinedUser.firstName, joinedUser.lastName].filter(Boolean).join(' ')

  return (
    <section className="setup-invite" aria-labelledby="setup-invite-title">
      <h3 id="setup-invite-title">
        <UserPlus size={20} aria-hidden="true" />{' '}
        {state === 'none' ? 'Invite your co-parent' : 'Your co-parent'}
      </h3>
      {!isOwner ? (
        <p className="setup-text">
          Your co-parent set up this household and shares it with you.
        </p>
      ) : state === 'none' ? (
        <fieldset className="setup-question">
          <legend>
            Would you like to invite a co-parent to get your summaries and calendar
            updates, so you’re both on the same page?
          </legend>
          <div className="setup-choice-row">
            <button
              type="button"
              aria-pressed={invite === 'yes'}
              disabled={busy}
              onClick={() => onInvite('yes')}
            >
              Yes, invite them
            </button>
            <button
              type="button"
              aria-pressed={invite === 'no'}
              disabled={busy}
              onClick={() => onInvite('no')}
            >
              Not now
            </button>
          </div>
          {invite === 'yes' && (
            <label className="setup-field">
              Their email address
              <input
                type="email"
                value={email}
                onChange={(event) => onEmail(event.target.value)}
                placeholder="name@example.com"
                maxLength={254}
                autoComplete="off"
                required
                disabled={busy}
              />
              <small>
                We’ll email them an invitation when you press “Save and continue”.
              </small>
            </label>
          )}
        </fieldset>
      ) : (
        <>
          <p className="setup-saved-note">
            <Check size={16} aria-hidden="true" />{' '}
            {state === 'joined'
              ? `${joinedName || 'Your co-parent'} has joined your household.`
              : `We invited ${invitedEmail || 'your co-parent'}. They haven’t joined yet.`}
          </p>
          {joinedUser?.email && <p className="setup-text">{joinedUser.email}</p>}
          <p className="setup-text">
            Is this the wrong person?{' '}
            <Link to="/parent/family">Change it in My Family.</Link>
          </p>
        </>
      )}
    </section>
  )
}

// Step 1: household
export function HouseholdStep({ dashboard, account, onSaved, onDone, onSkip }) {
  const household = dashboard.household
  const canInvite =
    (!household?.id || household.role === 'owner') &&
    getCoParentState(household) === 'none'
  const [name, setName] = useState(() =>
    account?.lastName ? `${account.lastName} Family` : '',
  )
  const [people, setPeople] = useState(() =>
    Math.max(2, (household?.familyMemberCount ?? 0) + 1),
  )
  const [invite, setInvite] = useState('')
  const [email, setEmail] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [questions, setQuestions] = useState([])
  const [created, setCreated] = useState(Boolean(household?.id))

  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    let hasHousehold = created
    try {
      if (!hasHousehold) {
        await createHousehold(name.trim() ? { name: name.trim() } : {})
        hasHousehold = true
        setCreated(true)
      }
      if (canInvite && invite === 'yes') {
        const result = await createHouseholdInvitationUnlessSelf(
          email,
          dashboard.account?.email,
          createHouseholdInvitation,
        )
        if (result.status === 'self-invitation') {
          setError(result.message)
          setBusy(false)
          return
        }
      }
    } catch (requestError) {
      setError(
        describeSaveError(
          requestError,
          hasHousehold
            ? 'Your household is saved, but the invitation could not be sent. Try again, or choose “Not now”.'
            : 'Your household could not be saved. Please try again.',
        ),
      )
      setBusy(false)
      return
    }
    const nextQuestions = getFollowUpQuestions(about)
    await onSaved()
    setBusy(false)
    if (nextQuestions.length) setQuestions(nextQuestions)
    else onDone()
  }

  if (questions.length) return <FollowUpQuestions questions={questions} onDone={onDone} />

  return (
    <form className="setup-form" onSubmit={save}>
      {household?.id ? (
        <div className="setup-question">
          <b>Your family name</b>
          <p className="setup-text">{household.name || 'No name yet'}</p>
        </div>
      ) : (
        <label className="setup-field">
          <b>What’s your family called?</b>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Chen Family"
            maxLength={100}
            autoComplete="off"
            disabled={busy || created}
            aria-describedby="setup-name-help"
          />
          <small id="setup-name-help">
            Use your family name or a nickname. You’ll see it on your dashboard.
          </small>
        </label>
      )}
      <div className="setup-question">
        <b id="setup-people">How many people are in your family, including you?</b>
        <div className="setup-number" role="group" aria-labelledby="setup-people">
          <button
            type="button"
            aria-label="One less"
            disabled={people <= 1 || busy}
            onClick={() => setPeople(people - 1)}
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <output aria-live="polite">{people}</output>
          <button
            type="button"
            aria-label="One more"
            disabled={people >= 15 || busy}
            onClick={() => setPeople(people + 1)}
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      <CoParentInvite
        household={household}
        invite={invite}
        onInvite={setInvite}
        email={email}
        onEmail={setEmail}
        busy={busy}
      />
      <label className="setup-field setup-question">
        <b>Tell us a bit about your household.</b>
        <textarea
          rows={4}
          value={about}
          onChange={(event) => setAbout(event.target.value)}
          maxLength={2000}
          disabled={busy}
          aria-describedby="setup-about-help"
        />
        <small id="setup-about-help">
          Who lives with you, your kids’ schools or activities, a shared custody schedule,
          a parent you help care for: anything that shapes your week.
        </small>
      </label>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <div className="setup-actions">
        <button className="button" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save and continue'}{' '}
          <ArrowRight size={16} aria-hidden="true" />
        </button>
        <button className="setup-skip" type="button" disabled={busy} onClick={onSkip}>
          Skip for now
        </button>
      </div>
    </form>
  )
}

// Steps 2 and 3: connect email and calendar
export function ConnectStep({ step, dashboard, onSaved, onDone, onSkip }) {
  const { provider, google, microsoft, text, list, getUrl } = connectSteps[step]
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [connection, setConnection] = useState(null)
  const [waiting, setWaiting] = useState(false)
  const [message, setMessage] = useState('')
  const popup = useRef(null)
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    // Show the account that is already connected, for example after pressing Edit.
    list()
      .then((connections) => {
        if (mounted.current)
          setConnection(connections.find((item) => item.status === 'connected') || null)
      })
      .catch(() => {})
    return () => {
      mounted.current = false
      popup.current?.cancel()
    }
  }, [list])

  async function connect() {
    if (waiting) return
    setMessage('')
    const findConnected = () =>
      list().then(
        (connections) => connections.find((item) => item.status === 'connected') || null,
      )
    const flow = launchOAuthPopup({
      url: getUrl(),
      provider,
      verifyCompletion: async () => Boolean(await findConnected()),
    })
    if (!flow.opened) {
      setMessage(
        flow.reason === 'busy'
          ? 'A Google window is already open. Finish or close it first.'
          : 'Your browser blocked the Google window. Allow pop-ups for ParentsOS and try again.',
      )
      return
    }
    popup.current = flow
    setWaiting(true)
    try {
      const outcome = await flow.result
      const connected = await findConnected()
      if (!mounted.current) return
      if (connected) {
        setConnection(connected)
        await onSaved()
      } else if (outcome.status === 'failure')
        setMessage(getOAuthCallbackFailureMessage(provider, { code: outcome.code }))
      else if (outcome.status !== 'cancelled')
        setMessage(
          getOAuthPopupClosedMessage(
            provider,
            outcome.status === 'closed',
            'connect',
            outcome.status === 'timeout',
          ),
        )
    } catch (error) {
      if (mounted.current) setMessage(describeConnectionError(error, google))
    } finally {
      popup.current = null
      if (mounted.current) setWaiting(false)
    }
  }

  function reconnectNeeded() {
    setConnection(null)
    setMessage(`Google access ended. Connect ${google} again to continue.`)
  }

  if (connection)
    return (
      <div className="setup-connected">
        <p className="setup-saved-note">
          <Check size={16} aria-hidden="true" /> {connection.email} is connected.
        </p>
        {step === 'email' ? (
          <GmailSetup
            connection={connection}
            autoOpen
            checkingLimit={getCheckingLimit(dashboard)}
            onReconnectRequired={reconnectNeeded}
          />
        ) : (
          <CalendarSetup
            connection={connection}
            autoOpen={!connection.selectedCalendarIds?.length}
            onReconnectRequired={reconnectNeeded}
            onSelectionSaved={(selectedCalendarIds) => {
              setConnection((current) => ({ ...current, selectedCalendarIds }))
              void onSaved()
            }}
          />
        )}
        <div className="setup-actions">
          <button
            className="button"
            type="button"
            onClick={() => {
              void onSaved()
              onDone()
            }}
          >
            Continue to the next step <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    )

  const details = connectionDetails[provider]
  return (
    <>
      <p className="setup-text">{text}</p>
      {message && (
        <p className="parent-inline-notice" role="status">
          {message}
        </p>
      )}
      {waiting ? (
        <div className="connect-waiting">
          <p role="status">
            Finish signing in with Google. The Google window may be behind this one.
          </p>
          <div>
            <button
              className="account-action"
              type="button"
              onClick={() => popup.current?.focus()}
            >
              Show Google window
            </button>
            <button
              className="text-button"
              type="button"
              onClick={() => popup.current?.cancel()}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="setup-actions">
          <button className="button" type="button" onClick={() => setDetailsOpen(true)}>
            Connect {google} <ArrowRight size={16} aria-hidden="true" />
          </button>
          <button
            className="setup-secondary"
            type="button"
            onClick={() => showMicrosoftComingSoon(microsoft)}
          >
            <MicrosoftLogo size={16} /> Connect {microsoft}
          </button>
          <button className="setup-skip" type="button" onClick={onSkip}>
            Skip for now
          </button>
        </div>
      )}
      <ConfirmDialog
        className="parent-glass-dialog connect-details-dialog"
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        icon={ShieldCheck}
        eyebrow="Your permission"
        title={details.title}
        description={details.description}
        confirmText={
          <>
            Continue to Google <ArrowRight size={16} aria-hidden="true" />
          </>
        }
        cancelText="Not now"
        footnote="You’ll review and approve Google’s permissions next."
        onConfirm={() => {
          void connect()
        }}
      >
        <ConnectDetails details={details} />
      </ConfirmDialog>
    </>
  )
}

// Step 4: family summary
export function SummaryStep({ configured, onFinished }) {
  const [preferences, setPreferences] = useState({
    frequency: 'daily',
    deliveryTime: '08:00',
    weeklyDay: 'monday',
  })
  const [saved, setSaved] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!configured) return undefined
    let active = true
    getSummaryPreferences()
      .then((result) => {
        if (!active) return
        setSaved(result.preferences)
        setPreferences({
          ...result.preferences,
          weeklyDay: result.preferences.weeklyDay || 'monday',
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [configured])

  const update = (change) => setPreferences((current) => ({ ...current, ...change }))

  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    const { frequency, deliveryTime, weeklyDay } = preferences
    try {
      const result = await saveSummaryPreferences({
        frequency,
        deliveryTime,
        weeklyDay: frequency === 'weekly' ? weeklyDay : null,
        timeZone:
          saved?.timeZone ||
          Intl.DateTimeFormat().resolvedOptions().timeZone ||
          'America/Toronto',
        enabled: true,
      })
      onFinished(result.preferences)
    } catch (requestError) {
      setError(
        describeSaveError(
          requestError,
          'Your summary could not be saved. Please try again.',
        ),
      )
      setBusy(false)
    }
  }

  return (
    <form className="setup-form" onSubmit={save}>
      <fieldset className="setup-question">
        <legend>When would you like your family summary?</legend>
        <div className="setup-frequency">
          {[
            ['daily', 'Daily', 'a quick look each morning'],
            ['weekly', 'Weekly', 'plan the week ahead'],
          ].map(([value, label, detail]) => (
            <label
              className={preferences.frequency === value ? 'is-selected' : ''}
              key={value}
            >
              <input
                type="radio"
                name="setup-frequency"
                value={value}
                checked={preferences.frequency === value}
                disabled={busy}
                onChange={() => update({ frequency: value })}
              />
              <span>
                <b>{label}:</b> {detail}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="setup-field-row">
        <label className="setup-field">
          <b>What time works best?</b>
          <input
            type="time"
            value={preferences.deliveryTime}
            required
            disabled={busy}
            onChange={(event) => update({ deliveryTime: event.target.value })}
          />
        </label>
        {preferences.frequency === 'weekly' && (
          <label className="setup-field">
            <b>Which day?</b>
            <select
              value={preferences.weeklyDay}
              disabled={busy}
              onChange={(event) => update({ weeklyDay: event.target.value })}
            >
              {weekdays.map((day) => (
                <option key={day} value={day}>
                  {day[0].toUpperCase() + day.slice(1)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <div className="setup-actions">
        <button className="button" type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Finish setup'} <Check size={16} aria-hidden="true" />
        </button>
      </div>
    </form>
  )
}

// Setup finished
export function SetupFinished({ preferences, onClose }) {
  return (
    <section
      className="parent-panel setup-card setup-finished"
      aria-labelledby="setup-finished-title"
    >
      <span className="setup-card-icon">
        <PartyPopper size={26} aria-hidden="true" />
      </span>
      <h2 id="setup-finished-title">You’re all set!</h2>
      <p>
        Your first summary arrives <b>{describeFirstSummary(preferences)}</b>. Everything
        comes to your inbox and your calendar, so there’s no need to check in here.
      </p>
      <p>
        Have something we might miss, like a text from the coach?{' '}
        <Link to="/parent/sources">Add it here.</Link>
      </p>
      <div className="setup-actions">
        <button className="button" type="button" onClick={onClose}>
          See my dashboard <ArrowRight size={16} aria-hidden="true" />
        </button>
      </div>
    </section>
  )
}

// Shows the current step
export function SetupGuide({
  dashboard,
  account,
  skipped,
  onSkippedChange,
  onRefresh,
  onFinished,
}) {
  const { done, current } = getSetupState(dashboard, skipped)
  // A step stays open here after it is saved, until the parent moves on.
  const [openStep, setOpenStep] = useState(null)
  const step = openStep || current
  const heading = useRef(null)
  const previousStep = useRef(step)
  const Icon =
    step === 'household'
      ? UsersRound
      : step === 'summary'
        ? Sparkles
        : connectSteps[step].icon

  useEffect(() => {
    if (previousStep.current === step) return
    previousStep.current = step
    heading.current?.focus({ preventScroll: true })
    heading.current
      ?.closest('.setup-guide')
      ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }, [step])

  function skip(id) {
    if (!done[id]) onSkippedChange([...new Set([...skipped, id])])
    setOpenStep(null)
  }

  function finishStep(id) {
    onSkippedChange(skipped.filter((entry) => entry !== id))
    setOpenStep(null)
  }

  async function refreshAndStay(id) {
    setOpenStep(id)
    await onRefresh()
  }

  const stepProps = {
    dashboard,
    account,
    onSaved: () => refreshAndStay(step),
    onDone: () => finishStep(step),
    onSkip: () => skip(step),
  }

  return (
    <div className="setup-guide">
      <p className="setup-progress-label">{getProgressLabel(step)}</p>
      <div className="setup-progress-bar" aria-hidden="true">
        {setupSteps.map((id) => (
          <i
            className={done[id] ? 'is-done' : id === step ? 'is-current' : ''}
            key={id}
          />
        ))}
      </div>
      {setupSteps.map((id) => {
        if (id === step)
          return (
            <section
              className="parent-panel setup-card"
              key={id}
              aria-labelledby="setup-step-title"
            >
              <span className="setup-card-icon">
                <Icon size={24} aria-hidden="true" />
              </span>
              <h2 id="setup-step-title" ref={heading} tabIndex={-1}>
                {stepNames[id]}
              </h2>
              {id === 'household' && <HouseholdStep {...stepProps} />}
              {(id === 'email' || id === 'calendar') && (
                <ConnectStep key={id} step={id} {...stepProps} />
              )}
              {id === 'summary' && (
                <SummaryStep configured={done.summary} onFinished={onFinished} />
              )}
            </section>
          )
        if (!done[id] && !skipped.includes(id)) return null
        return (
          <div className={`setup-done-line${done[id] ? '' : ' is-skipped'}`} key={id}>
            <span aria-hidden="true">
              {done[id] ? (
                <Check size={16} strokeWidth={3} />
              ) : (
                <Minus size={16} strokeWidth={3} />
              )}
            </span>
            <b>
              {stepNames[id]}
              {!done[id] && <small> Skipped for now</small>}
            </b>
            <button
              type="button"
              onClick={() => setOpenStep(id)}
              aria-label={`${done[id] ? 'Edit' : 'Add'}: ${stepNames[id]}`}
            >
              {done[id] ? 'Edit' : 'Add'}
            </button>
          </div>
        )
      })}
    </div>
  )
}
