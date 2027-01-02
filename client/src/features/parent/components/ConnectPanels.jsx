// Panels for connecting and reconnecting
import { useEffect, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { calendarSteps, countChoices, gmailSteps } from '../services/connectionSetup'
import { getGmailPreferences } from '../services/gmailService'
import { OAuthRecoveryActions } from './OAuthRecoveryActions'
import { SetupSteps } from './SetupSteps'

const stepLabels = { gmail: gmailSteps, calendar: calendarSteps }

const startText = {
  gmail: {
    title: 'Never miss a school email',
    text: 'You choose whose emails we look for. You can stop and finish later.',
    button: 'Connect Gmail',
  },
  calendar: {
    title: 'See every family event together',
    text: 'You choose which calendars show in ParentsOS. You can stop and finish later.',
    button: 'Connect Google Calendar',
  },
}

// Waiting for Google
export function GoogleWaiting({ windowClosed, onShow, onCancel }) {
  return (
    <div className="acct-panel is-waiting">
      <h3>{windowClosed ? 'Checking your account' : 'Finish signing in with Google'}</h3>
      <p role="status">
        {windowClosed
          ? 'The Google window closed. Checking whether your account was connected…'
          : 'The Google window may be behind this one.'}
      </p>
      <div className="acct-actions">
        {!windowClosed && (
          <button className="account-action" type="button" onClick={onShow}>
            Show Google window
          </button>
        )}
        <button className="text-button" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  )
}

// Cancelled, blocked or failed
export function ConnectNotice({ notice, busy, onRetry, onDismiss }) {
  return (
    <div className="acct-panel is-waiting">
      <p role="status">{notice.text}</p>
      {notice.canRetry && (
        <OAuthRecoveryActions canSkip busy={busy} onRetry={onRetry} onSkip={onDismiss} />
      )}
    </div>
  )
}

// Nothing connected yet
export function ConnectStart({ provider, waiting, notice, disabled, onConnect }) {
  const { title, text, button } = startText[provider]
  const isBusy = Boolean(waiting)
  return (
    <div className="connection-setup">
      <SetupSteps
        labels={stepLabels[provider]}
        currentIndex={0}
        label={`${button} setup`}
        details={[isBusy ? 'Waiting for Google' : 'Start here']}
      />
      {waiting || notice || (
        <div className="acct-panel">
          <h3>{title}</h3>
          <p>{text}</p>
          <div className="acct-actions">
            <button
              className="button small-parent-button"
              type="button"
              disabled={disabled}
              onClick={onConnect}
            >
              {button} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// Google access lost
export function ReconnectPanel({ provider, connection, disabled, onReconnect }) {
  const isGmail = provider === 'gmail'
  const [gmailCount, setGmailCount] = useState(0)
  const count = isGmail ? gmailCount : connection.selectedCalendarIds?.length || 0

  // How many senders are saved
  useEffect(() => {
    if (!isGmail) return undefined
    let active = true
    getGmailPreferences(connection.id)
      .then((preferences) => {
        if (active) setGmailCount(countChoices(preferences))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [connection.id, isGmail])

  return (
    <div className="connection-setup">
      <SetupSteps
        labels={stepLabels[provider]}
        currentIndex={count ? 2 : 1}
        label={isGmail ? 'Gmail setup' : 'Google Calendar setup'}
        details={['Access lost', count ? `${count} chosen` : '', isGmail ? 'Paused' : '']}
        hasProblem
      />
      <div className="acct-panel is-problem">
        <h3>Reconnect to continue</h3>
        <p>
          Google stopped sharing this account with us. Choose <b>{connection.email}</b> in
          the Google window.
        </p>
        {count > 0 && (
          <p>
            {isGmail
              ? 'Your choices are saved. After you reconnect, turn on email checking again.'
              : 'Your chosen calendars are saved.'}
          </p>
        )}
        <div className="acct-actions">
          <button
            className="button small-parent-button"
            type="button"
            disabled={disabled}
            onClick={onReconnect}
          >
            Reconnect <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
