// Turn email checking on or off
import { useEffect, useId, useRef, useState } from 'react'
import { MailCheck, MailX } from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { showSuccess } from '../../../components/ui/notifications/toastService'
import {
  disableGmailMonitoring,
  enableGmailMonitoring,
  getGmailSyncStatus,
} from '../services/gmailService'
import {
  describeCheckingConsent,
  describeSync,
  getMonitoringErrorMessage,
  hasAllowedSelection,
  isReconnectRequired,
} from '../services/gmailMonitoringPresentation'

// Save the change, or say what went wrong
function useMonitoringChange({ connectionId, onChanged, onFailed, onReconnectRequired }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(false)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  async function change(request) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const monitoring = await request()
      if (mounted.current) onChanged(monitoring)
    } catch (failure) {
      if (!mounted.current) return
      setError(getMonitoringErrorMessage(failure))
      if (isReconnectRequired(failure)) onReconnectRequired?.(connectionId)
      else await onFailed?.()
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return { busy, error, change }
}

// Last step: ask for a yes
export function TurnOnChecking({
  connectionId,
  monitoring,
  checkingLimit,
  isAskingAgain,
  headingRef,
  onChanged,
  onFailed,
  onReconnectRequired,
  onBack,
  onLater,
}) {
  const [approved, setApproved] = useState(false)
  const [isMissing, setIsMissing] = useState(false)
  const agreeBox = useRef(null)
  const missingId = useId()
  const { busy, error, change } = useMonitoringChange({
    connectionId,
    onChanged,
    onFailed,
    onReconnectRequired,
  })
  const canTurnOn = !checkingLimit && hasAllowedSelection(monitoring.scope)

  function turnOn() {
    // The box must be checked first
    if (!approved) {
      setIsMissing(true)
      agreeBox.current?.focus()
      return
    }
    void change(async () => {
      const next = await enableGmailMonitoring(connectionId, monitoring)
      showSuccess('Email checking is on', 'You can turn it off at any time.')
      return next
    }).then(() => setApproved(false))
  }

  return (
    <div className="acct-panel">
      <h3 ref={headingRef} tabIndex={-1}>
        {isAskingAgain ? 'Turn checking on again' : 'Turn on email checking'}
      </h3>
      {checkingLimit && (
        <p className="acct-note" role="note">
          {checkingLimit}
        </p>
      )}
      <label className="acct-consent">
        <input
          ref={agreeBox}
          type="checkbox"
          required
          aria-invalid={isMissing}
          aria-describedby={isMissing ? missingId : undefined}
          checked={approved}
          disabled={!canTurnOn || busy}
          onChange={(event) => {
            setApproved(event.target.checked)
            setIsMissing(false)
          }}
        />
        <span>
          {describeCheckingConsent(monitoring.scope)}{' '}
          <b className="acct-required" aria-hidden="true">
            *
          </b>
        </span>
      </label>
      {isMissing && (
        <p className="parent-form-message is-error" id={missingId} role="alert">
          Check this box to turn on email checking.
        </p>
      )}
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <div className="acct-actions">
        <button
          className="button small-parent-button"
          type="button"
          disabled={!canTurnOn || busy}
          onClick={turnOn}
        >
          {busy ? 'Turning on…' : 'Turn on checking'}
        </button>
        <button className="text-button" type="button" disabled={busy} onClick={onBack}>
          Back
        </button>
        <button className="text-button" type="button" disabled={busy} onClick={onLater}>
          Finish later
        </button>
      </div>
    </div>
  )
}

// On and off switch
export function CheckingSwitch({
  connectionId,
  monitoring,
  checkingLimit,
  onAsk,
  onChanged,
  onFailed,
  onReconnectRequired,
}) {
  const [confirming, setConfirming] = useState(false)
  const [sync, setSync] = useState(null)
  const { busy, error, change } = useMonitoringChange({
    connectionId,
    onChanged,
    onFailed,
    onReconnectRequired,
  })
  const { enabled, revision } = monitoring

  // When the last check ran
  useEffect(() => {
    if (!enabled) return undefined
    let active = true
    getGmailSyncStatus(connectionId)
      .then((next) => {
        if (active) setSync(next)
      })
      .catch(() => {
        if (active) setSync(null)
      })
    return () => {
      active = false
    }
  }, [connectionId, enabled, revision])

  const offText = checkingLimit || 'Off. Turn it on so we can look for these emails.'

  return (
    <>
      <div className="acct-row">
        <span className="acct-avatar" aria-hidden="true">
          {enabled ? <MailCheck size={17} /> : <MailX size={17} />}
        </span>
        <div className="acct-row-text">
          <b>Email checking</b>
          <small role="status">
            {enabled ? ['On', describeSync(sync)].filter(Boolean).join('. ') : offText}
          </small>
        </div>
        <button
          className="acct-switch"
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label="Email checking"
          disabled={busy || (!enabled && Boolean(checkingLimit))}
          onClick={() => (enabled ? setConfirming(true) : onAsk())}
        >
          <i aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog
        className="parent-glass-dialog"
        open={confirming}
        onOpenChange={setConfirming}
        icon={MailX}
        eyebrow="Email checking"
        title="Turn off email checking?"
        description="When you turn this off, you’ll no longer receive updates from ParentsOS about your emails."
        confirmText="Turn off"
        cancelText="Keep it on"
        onConfirm={() =>
          change(async () => {
            const next = await disableGmailMonitoring(connectionId)
            showSuccess('Email checking is off', 'Your choices are still saved.')
            return next
          })
        }
      />
    </>
  )
}
