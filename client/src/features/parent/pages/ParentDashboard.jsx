// Parent dashboard
import { useCallback, useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { getDashboardData } from '../services/dashboardService'
import { getDashboardPresentation } from '../services/dashboardPresentation'
import {
  getHomeAttention,
  getSetupState,
  readSkippedSteps,
  saveSkippedSteps,
} from '../services/dashboardSetup'
import { loadWeekEvents } from '../services/parentNotifications'
import { showError } from '../../../components/ui/notifications/toastService'
import { AccessLostNotice } from '../components/AccessLostNotice'
import { getAccessLostNotices } from '../services/accessLost'
import { FamilyDashboard } from '../components/FamilyDashboard'
import { SetupFinished, SetupGuide } from '../components/SetupGuide'
import './ParentDashboard.css'

// Welcome message
export function DashboardWelcome({
  presentation,
  isSetup = false,
  attentionCount = 0,
  isChecked = true,
}) {
  const name = presentation.displayName ? `, ${presentation.displayName}` : ''
  if (isSetup)
    return (
      <div>
        <p className="parent-eyebrow">ACCOUNT SETUP</p>
        <h1>
          {presentation.greeting}
          {name}! Let’s get your family space set up. It only takes a few minutes.
        </h1>
        <p>
          Only include as much detail as you want. Whatever you choose to share helps us
          tailor your summaries and suggestions to your family.
        </p>
      </div>
    )
  return (
    <div>
      <h1>
        {presentation.greeting}
        {name}!
      </h1>
      <p>
        {attentionCount > 0
          ? `${attentionCount === 1 ? 'One thing needs' : `${attentionCount} things need`} you. `
          : isChecked && 'Nothing needs you right now. '}
        Here’s what’s happening in <strong>{presentation.householdName}</strong>.
      </p>
    </div>
  )
}

const loadingCalendar = { status: 'loading', events: [] }

// Dashboard page
export default function ParentDashboard() {
  const { account } = useOutletContext() || {}
  const [dashboard, setDashboard] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [skippedChange, setSkippedChange] = useState(null)
  const [finishedPreferences, setFinishedPreferences] = useState(null)
  const [calendar, setCalendar] = useState(loadingCalendar)
  const [calendarAttempt, setCalendarAttempt] = useState(0)
  const hasCalendar = dashboard?.calendar?.connectedAccountCount > 0

  const refresh = useCallback(
    () =>
      getDashboardData()
        .then((data) => {
          setDashboard(data)
          setError('')
        })
        .catch(() => {
          // The page keeps showing what it already has. The next load tries again.
        }),
    [],
  )

  useEffect(() => {
    let active = true
    getDashboardData()
      .then((data) => {
        if (active) setDashboard(data)
      })
      .catch((requestError) => {
        if (!active) return
        const message =
          requestError.status === 401
            ? 'Your session ended. Sign in again to view your family dashboard.'
            : 'Your family dashboard could not load. Check your connection and try again.'
        setError(message)
        showError('Dashboard Could Not Be Loaded', message, {
          id: 'dashboard-load-error',
        })
      })
    return () => {
      active = false
    }
  }, [attempt])

  // Events for the next 7 days
  useEffect(() => {
    if (!hasCalendar) return undefined
    let active = true
    loadWeekEvents().then((result) => {
      if (active) setCalendar(result)
    })
    return () => {
      active = false
    }
  }, [hasCalendar, calendarAttempt])

  if (!dashboard && error) {
    return (
      <div className="parent-dashboard-page">
        <div className="parent-page-heading">
          <div>
            <h1>Dashboard</h1>
          </div>
        </div>
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
        <button
          className="button small-parent-button"
          type="button"
          onClick={() => {
            setError('')
            setAttempt((value) => value + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }

  if (!dashboard) {
    return (
      <div className="parent-dashboard-page">
        <p className="parent-inline-notice" role="status">
          Loading your dashboard…
        </p>
      </div>
    )
  }

  const accountId = dashboard.account?.id || ''
  const skipped = skippedChange ?? readSkippedSteps(accountId)
  const presentation = getDashboardPresentation(dashboard, account)
  const isSetup = !getSetupState(dashboard, skipped).finished && !finishedPreferences

  const attention = getHomeAttention(dashboard, hasCalendar ? calendar : null)

  // Remember skipped steps
  function updateSkipped(next) {
    setSkippedChange(next)
    saveSkippedSteps(accountId, next)
  }

  return (
    <div className="parent-dashboard-page">
      <div className={`parent-welcome-row${isSetup ? ' is-setup' : ''}`}>
        <DashboardWelcome
          presentation={presentation}
          isSetup={isSetup}
          attentionCount={attention.count}
          isChecked={!attention.checking && !attention.failed}
        />
      </div>
      <AccessLostNotice notices={getAccessLostNotices(dashboard)} />
      {isSetup ? (
        <SetupGuide
          dashboard={dashboard}
          account={account}
          skipped={skipped}
          onSkippedChange={updateSkipped}
          onRefresh={refresh}
          onFinished={(preferences) => {
            setFinishedPreferences(preferences)
            void refresh()
          }}
        />
      ) : finishedPreferences ? (
        <SetupFinished
          preferences={finishedPreferences}
          onClose={() => setFinishedPreferences(null)}
        />
      ) : (
        <FamilyDashboard
          dashboard={dashboard}
          presentation={presentation}
          attention={attention}
          calendar={calendar}
          onRetryCalendar={() => {
            setCalendar(loadingCalendar)
            setCalendarAttempt((value) => value + 1)
          }}
        />
      )}
    </div>
  )
}
