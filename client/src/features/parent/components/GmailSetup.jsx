// Choose emails to check
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import {
  getGmailMonitoring,
  getGmailPreferences,
  saveGmailPreferences,
} from '../services/gmailService'
import {
  describeMonitoringScope,
  getMonitoringErrorMessage,
  isReconnectRequired,
} from '../services/gmailMonitoringPresentation'
import {
  countChoices,
  getGmailStep,
  gmailSteps,
  withoutChoice,
} from '../services/connectionSetup'
import { isWholeInbox } from '../services/gmailChoices'
import { keepCheckingOn } from '../services/keepChecking'
import { describeConnectionError } from '../services/connectionErrors'
import {
  showSuccess,
  showWarning,
} from '../../../components/ui/notifications/toastService'
import { GmailChosenSummary } from './GmailChosenSummary'
import { GmailPicker } from './GmailPicker'
import { CheckingSwitch, TurnOnChecking } from './GmailMonitoringPanel'
import { SetupSteps } from './SetupSteps'

const stepIndex = { choose: 1, 'turn-on': 2, done: 3 }

// Words under each tick
function getGmailDetails(step, preferences, isAsking) {
  const count = countChoices(preferences)
  const chosen = isWholeInbox(preferences) ? 'Whole inbox' : `${count} chosen`
  const lastStep = { choose: '', 'turn-on': isAsking ? 'Last step' : 'Off', done: 'On' }
  return ['Done', count ? chosen : 'Next', lastStep[step]]
}

// Email setup
export function GmailSetup({
  connection,
  autoOpen = false,
  checkingLimit = '',
  onReconnectRequired,
}) {
  const [state, setState] = useState({
    loading: true,
    error: '',
    preferences: null,
    monitoring: null,
  })
  const [open, setOpen] = useState(autoOpen)
  const [editing, setEditing] = useState(false)
  const [isAskingAgain, setIsAskingAgain] = useState(false)
  const heading = useRef(null)
  const shouldFocus = useRef(autoOpen)
  const mounted = useRef(false)
  const connectionId = connection.id

  const load = useCallback(async () => {
    try {
      const [preferences, monitoring] = await Promise.all([
        getGmailPreferences(connectionId),
        getGmailMonitoring(connectionId),
      ])
      if (mounted.current)
        setState({ loading: false, error: '', preferences, monitoring })
    } catch (failure) {
      if (mounted.current)
        setState({
          loading: false,
          error: describeConnectionError(failure, 'Gmail'),
          preferences: null,
          monitoring: null,
        })
    }
  }, [connectionId])

  useEffect(() => {
    mounted.current = true
    void Promise.resolve().then(load)
    return () => {
      mounted.current = false
    }
  }, [load])

  // Read the saved settings again, and keep the page if that fails
  async function refresh() {
    const next = await Promise.all([
      getGmailPreferences(connectionId),
      getGmailMonitoring(connectionId),
    ]).catch(() => null)
    if (!next || !mounted.current) return
    const [preferences, monitoring] = next
    setState((value) => ({ ...value, preferences, monitoring }))
  }

  const savedStep = state.preferences ? getGmailStep(state) : null
  const step = editing ? 'choose' : savedStep
  const isChoosing = step === 'choose' && (open || editing)
  const isAsking = step === 'turn-on' && open
  const showStep = isChoosing || isAsking

  useEffect(() => {
    if (!shouldFocus.current || !step || !heading.current) return
    shouldFocus.current = false
    heading.current.focus({ preventScroll: true })
    heading.current.closest('.connection-setup')?.scrollIntoView({ block: 'nearest' })
  }, [step, showStep])

  function moveTo(change) {
    shouldFocus.current = true
    change()
  }

  // Checking was turned on or off
  function handleChecking(monitoring) {
    if (monitoring.enabled) shouldFocus.current = true
    setIsAskingAgain(false)
    setOpen(false)
    setState((value) => ({ ...value, monitoring }))
  }

  async function handleSaved(preferences, { later = false, wasOn = false } = {}) {
    // The choices are saved by now, so a failed status check must not look like a failed save.
    let problem = null
    const monitoring = await keepCheckingOn(
      connectionId,
      preferences,
      wasOn,
      (failure) => {
        problem = failure
      },
    ).catch(() => null)
    if (!mounted.current) return
    if (!monitoring) {
      setEditing(false)
      await load()
      return
    }
    if (problem)
      showWarning(
        'Choices saved, but email checking is off',
        getMonitoringErrorMessage(problem),
      )
    else showSuccess('Choices saved', `Saved: ${describeMonitoringScope(preferences)}.`)
    moveTo(() => {
      setState((value) => ({ ...value, preferences, monitoring }))
      setEditing(false)
      setIsAskingAgain(Boolean(wasOn && !monitoring.enabled))
      setOpen(!later && !monitoring.enabled)
    })
  }

  async function stopWatching({ kind, id, name }) {
    try {
      // Start from what is saved now, so a change made in another tab is not undone.
      const latest = await getGmailPreferences(connectionId)
      const preferences = latest[kind]?.includes(id)
        ? await saveGmailPreferences(connectionId, withoutChoice(latest, kind, id))
        : latest
      const monitoring = await getGmailMonitoring(connectionId).catch(() => null)
      if (!mounted.current) return
      if (monitoring) setState((value) => ({ ...value, preferences, monitoring }))
      else await load()
      showSuccess('Turned off', `ParentsOS is no longer watching ${name}.`)
    } catch (failure) {
      if (isReconnectRequired(failure)) onReconnectRequired(connectionId)
      throw failure
    }
  }

  if (state.loading)
    return (
      <p className="integration-loading" role="status">
        Checking your setup…
      </p>
    )
  if (!state.preferences)
    return (
      <p className="parent-form-message is-error" role="alert">
        {state.error}{' '}
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setState((value) => ({ ...value, loading: true }))
            void load()
          }}
        >
          Retry
        </button>
      </p>
    )

  const { preferences, monitoring } = state
  const isFinished = savedStep === 'done'
  const shownStep = isFinished ? 'done' : step
  const shared = {
    connectionId,
    monitoring,
    checkingLimit,
    onChanged: handleChecking,
    onFailed: refresh,
    onReconnectRequired,
  }

  return (
    <div className="connection-setup">
      <SetupSteps
        labels={gmailSteps}
        currentIndex={stepIndex[shownStep]}
        label="Gmail setup"
        details={getGmailDetails(shownStep, preferences, isAsking)}
      />

      {/* Skipped earlier */}
      {step === 'choose' && !isChoosing && (
        <div className="acct-panel">
          <h3 ref={heading} tabIndex={-1}>
            Pick up where you left off
          </h3>
          <p>Your Gmail is connected. Next, choose whose emails we look for.</p>
          <div className="acct-actions">
            <button
              className="button small-parent-button"
              type="button"
              onClick={() => moveTo(() => setOpen(true))}
            >
              Continue setup <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Choose senders */}
      {isChoosing && (
        <div className="acct-panel">
          <h3 ref={heading} tabIndex={-1}>
            Whose emails should we look for?
          </h3>
          {checkingLimit && !isFinished && (
            <p className="acct-note" role="note">
              {checkingLimit}
            </p>
          )}
          <GmailPicker
            connection={connection}
            saved={preferences}
            isFinished={isFinished}
            onSaved={handleSaved}
            onCancel={() => moveTo(() => setEditing(false))}
            onLater={() => moveTo(() => setOpen(false))}
            onReconnectRequired={onReconnectRequired}
          />
        </div>
      )}

      {/* Turn on checking */}
      {isAsking && (
        <TurnOnChecking
          {...shared}
          isAskingAgain={isAskingAgain}
          headingRef={heading}
          onBack={() => moveTo(() => setEditing(true))}
          onLater={() => moveTo(() => setOpen(false))}
        />
      )}

      {/* Summary */}
      {step !== 'choose' && !isAsking && (
        <div className="acct-panel is-summary">
          <GmailChosenSummary
            connectionId={connectionId}
            preferences={preferences}
            isOn={monitoring.enabled}
            headingRef={heading}
            onChange={() => moveTo(() => setEditing(true))}
            onStopWatching={stopWatching}
          />
          <CheckingSwitch {...shared} onAsk={() => moveTo(() => setOpen(true))} />
        </div>
      )}
    </div>
  )
}
