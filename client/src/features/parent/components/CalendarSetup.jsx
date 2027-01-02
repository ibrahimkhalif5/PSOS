// Choose calendars
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarPlus, Settings2 } from 'lucide-react'
import {
  getSelectedCalendarIds,
  listAvailableCalendars,
  saveSelectedCalendarIds,
} from '../services/calendarService'
import { calendarSteps, getCalendarStep } from '../services/connectionSetup'
import { CALENDAR_COLORS } from '../services/calendarView'
import { describeConnectionError } from '../services/connectionErrors'
import { isReconnectRequired } from '../services/gmailMonitoringPresentation'
import { showSuccess } from '../../../components/ui/notifications/toastService'
import { SetupSteps } from './SetupSteps'

const MAX_CALENDARS = 100
const SHOWN_AT_FIRST = 5

// List of calendars
function CalendarPicker({
  connectionId,
  savedIds,
  draftIds,
  onSaved,
  onCancel,
  onLater,
  onUseAnother,
  onReconnectRequired,
}) {
  const [state, setState] = useState({ loading: true, error: '', calendars: [] })
  const [selectedIds, setSelectedIds] = useState(savedIds)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleFailure = useCallback(
    (failure) => {
      if (isReconnectRequired(failure)) onReconnectRequired(connectionId)
      return describeConnectionError(failure, 'Calendar')
    },
    [connectionId, onReconnectRequired],
  )

  const load = useCallback(
    (isActive = () => true) =>
      Promise.all([
        listAvailableCalendars(connectionId),
        getSelectedCalendarIds(connectionId),
      ])
        .then(([calendars, ids]) => {
          if (!isActive()) return
          // Leave out calendars that are gone from Google
          const available = new Set(calendars.map((calendar) => calendar.id))
          setSelectedIds((draftIds || ids).filter((id) => available.has(id)))
          setState({ loading: false, error: '', calendars })
        })
        .catch((failure) => {
          if (isActive())
            setState({ loading: false, error: handleFailure(failure), calendars: [] })
        }),
    [connectionId, draftIds, handleFailure],
  )

  function reload() {
    setState((value) => ({ ...value, loading: true, error: '' }))
    void load()
  }

  useEffect(() => {
    let active = true
    void load(() => active)
    return () => {
      active = false
    }
  }, [load])

  function toggle(id) {
    const selected = selectedIds.includes(id)
    if (!selected && selectedIds.length >= MAX_CALENDARS) {
      setError(`You can choose up to ${MAX_CALENDARS} calendars.`)
      return
    }
    setError('')
    setSelectedIds(
      selected ? selectedIds.filter((entry) => entry !== id) : [...selectedIds, id],
    )
  }

  async function save() {
    setSaving(true)
    setError('')
    try {
      onSaved(await saveSelectedCalendarIds(connectionId, selectedIds))
    } catch (failure) {
      setError(handleFailure(failure))
      setSaving(false)
    }
  }

  if (state.loading)
    return (
      <p className="integration-loading" role="status">
        Loading your calendars…
      </p>
    )
  if (state.error)
    return (
      <p className="parent-form-message is-error" role="alert">
        {state.error}{' '}
        <button type="button" className="text-button" onClick={reload}>
          Retry
        </button>
      </p>
    )

  if (!state.calendars.length)
    return (
      <>
        <p role="status">This Google account has no calendars we can show.</p>
        <div className="acct-actions">
          {onUseAnother && (
            <button
              className="button small-parent-button"
              type="button"
              onClick={onUseAnother}
            >
              Use another account
            </button>
          )}
          <button className="account-action" type="button" onClick={reload}>
            Check again
          </button>
          <button className="text-button" type="button" onClick={onCancel}>
            {savedIds.length ? 'Cancel' : 'Finish later'}
          </button>
        </div>
      </>
    )

  return (
    <div className="connection-step-body">
      <div
        className="integration-choice-list"
        role="group"
        aria-label="Available calendars"
      >
        {state.calendars.map((calendar) => (
          <label key={calendar.id}>
            <input
              type="checkbox"
              checked={selectedIds.includes(calendar.id)}
              disabled={saving}
              onChange={() => toggle(calendar.id)}
            />
            <span>
              <b>
                {calendar.summary}
                {calendar.primary ? ' · Main calendar' : ''}
              </b>
              {calendar.timeZone && <small>{calendar.timeZone}</small>}
            </span>
          </label>
        ))}
      </div>
      <p className="integration-selection-count" aria-live="polite">
        {selectedIds.length
          ? `${selectedIds.length} chosen`
          : savedIds.length
            ? 'With nothing chosen, no events from this account will show.'
            : 'Choose at least one calendar to continue.'}
      </p>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <div className="connection-step-actions">
        <button
          className="button small-parent-button"
          type="button"
          disabled={saving || (!selectedIds.length && !savedIds.length)}
          onClick={save}
        >
          {saving ? (
            'Saving…'
          ) : savedIds.length && selectedIds.length ? (
            'Save changes'
          ) : selectedIds.length || !savedIds.length ? (
            <>
              Save and finish <ArrowRight size={15} aria-hidden="true" />
            </>
          ) : (
            'Save'
          )}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={saving}
          onClick={savedIds.length ? onCancel : () => onLater(selectedIds)}
        >
          {savedIds.length ? 'Cancel' : 'Finish later'}
        </button>
      </div>
    </div>
  )
}

// Calendars after setup
function ChosenCalendars({ connectionId, ids, colorStart, onReconnectRequired }) {
  const [names, setNames] = useState(null)
  const [failed, setFailed] = useState(false)
  const [showAll, setShowAll] = useState(false)

  // Calendar names
  useEffect(() => {
    let active = true
    listAvailableCalendars(connectionId)
      .then((calendars) => {
        if (active) setNames(new Map(calendars.map((item) => [item.id, item.summary])))
      })
      .catch((failure) => {
        if (!active) return
        if (isReconnectRequired(failure)) onReconnectRequired(connectionId)
        setFailed(true)
      })
    return () => {
      active = false
    }
  }, [connectionId, onReconnectRequired])

  if (failed)
    return (
      <p>
        {ids.length} {ids.length === 1 ? 'calendar' : 'calendars'} chosen. We couldn’t
        load the names right now.
      </p>
    )
  if (!names)
    return (
      <p className="integration-loading" role="status">
        Loading your calendars…
      </p>
    )

  const shown = showAll ? ids : ids.slice(0, SHOWN_AT_FIRST)
  return (
    <>
      <ul className="acct-rows">
        {shown.map((id, index) => (
          <li className="acct-row" key={id}>
            <span
              className={`acct-dot is-color-${(colorStart + index) % CALENDAR_COLORS}`}
              aria-hidden="true"
            />
            <div className="acct-row-text">
              <span>{names.get(id) || 'Calendar no longer in Google'}</span>
            </div>
          </li>
        ))}
      </ul>
      {ids.length > SHOWN_AT_FIRST && (
        <button
          className="text-button acct-show-all"
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Show fewer' : `Show all ${ids.length}`}
        </button>
      )}
    </>
  )
}

// Calendar setup
export function CalendarSetup({
  connection,
  autoOpen = false,
  colorStart = 0,
  onSelectionSaved,
  onReconnectRequired,
  onUseAnother,
}) {
  const [open, setOpen] = useState(autoOpen)
  const [draftIds, setDraftIds] = useState(null)
  const heading = useRef(null)
  const shouldFocus = useRef(autoOpen)
  const savedIds = connection.selectedCalendarIds || []
  const count = savedIds.length
  const isFinished = getCalendarStep(savedIds) === 'done'

  useEffect(() => {
    if (!shouldFocus.current || !heading.current) return
    shouldFocus.current = false
    heading.current.focus({ preventScroll: true })
    heading.current.closest('.connection-setup')?.scrollIntoView({ block: 'nearest' })
  }, [open, isFinished])

  function show(next) {
    shouldFocus.current = true
    setOpen(next)
  }

  function handleSaved(ids) {
    setDraftIds(null)
    onSelectionSaved(ids)
    showSuccess('Calendars saved', 'Your chosen calendars were saved.')
    show(false)
  }

  // Saving would finish the setup, so the ticks only stay while this page is open
  function finishLater(ids) {
    setDraftIds(ids)
    show(false)
  }

  return (
    <div className="connection-setup">
      <SetupSteps
        labels={calendarSteps}
        currentIndex={isFinished ? calendarSteps.length : 1}
        label="Google Calendar setup"
        details={['Done', count ? `${count} chosen` : 'Next']}
      />

      {/* Skipped earlier */}
      {!open && !isFinished && (
        <div className="acct-panel">
          <h3 ref={heading} tabIndex={-1}>
            Pick up where you left off
          </h3>
          <p>Your account is connected. Next, choose your calendars.</p>
          <div className="acct-actions">
            <button
              className="button small-parent-button"
              type="button"
              onClick={() => show(true)}
            >
              Continue setup <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Choose calendars */}
      {open && (
        <div className="acct-panel">
          <h3 ref={heading} tabIndex={-1}>
            Which calendars should we show?
          </h3>
          <p>Only the calendars you choose will show in My Calendar.</p>
          <CalendarPicker
            connectionId={connection.id}
            savedIds={savedIds}
            draftIds={draftIds}
            onSaved={handleSaved}
            onCancel={() => show(false)}
            onLater={finishLater}
            onReconnectRequired={onReconnectRequired}
            onUseAnother={onUseAnother}
          />
        </div>
      )}

      {/* Summary */}
      {!open && isFinished && (
        <div className="acct-panel is-summary">
          <header className="acct-panel-head">
            <h3 ref={heading} tabIndex={-1}>
              Calendars you chose
            </h3>
            <button className="account-action" type="button" onClick={() => show(true)}>
              <Settings2 size={15} aria-hidden="true" /> Change
            </button>
          </header>
          <ChosenCalendars
            connectionId={connection.id}
            ids={savedIds}
            colorStart={colorStart}
            onReconnectRequired={onReconnectRequired}
          />
          <div className="acct-row">
            <span className="acct-avatar" aria-hidden="true">
              <CalendarPlus size={17} />
            </span>
            <div className="acct-row-text">
              <b>Adding and editing events</b>
              <small>
                {connection.canWriteEvents
                  ? 'Allowed, only when you ask'
                  : 'Not allowed yet. We’ll ask the first time you change an event.'}
              </small>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
