import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ArrowRight, Bell, CalendarDays, Check, CircleAlert, Home, Link2, Mail, SlidersHorizontal, UsersRound } from 'lucide-react'
import { getDashboardData } from '../services/dashboardService'
import { showError } from '../../../components/ui/notifications/toastService'

const setupLinks = {
  'account-settings': '/parent/settings',
  'household-settings': '/parent/family',
  'family-members': '/parent/family',
  'connected-accounts': '/parent/accounts',
  'gmail-source-selection': '/parent/accounts',
  'summary-preferences': '/parent/preferences',
}

const setupLabels = {
  complete: 'Complete',
  incomplete: 'Needs attention',
  not_started: 'Not started',
  reconnect_required: 'Reconnect required',
}

const activitySections = [
  ['recentlyFound', 'Recently found'],
  ['needsAttention', 'Needs your attention'],
  ['suggestedActions', 'Suggested actions'],
  ['recentSummaries', 'Recent summaries'],
]

function humanize(value) {
  if (!value) return 'Unknown'
  return value.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export default function ParentDashboard() {
  const { account } = useOutletContext() || {}
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getDashboardData().then((data) => {
      if (active) setDashboard(data)
    }).catch((requestError) => {
      if (!active) return
      setError(requestError.message)
      showError('Dashboard Could Not Be Loaded', requestError.message, { id: 'dashboard-load-error' })
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [attempt])

  if (loading && !dashboard) {
    return <div className="parent-dashboard-page"><p className="parent-inline-notice" role="status">Loading your dashboard…</p></div>
  }

  if (error && !dashboard) {
    return <div className="parent-dashboard-page"><div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR FAMILY SPACE</p><h1>Dashboard</h1></div></div><p className="parent-form-message is-error" role="alert">{error}</p><button className="button small-parent-button" type="button" onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1) }}>Try again</button></div>
  }

  if (!dashboard) return null

  const household = dashboard.household
  const gmail = dashboard.gmail
  const calendar = dashboard.calendar
  const summary = dashboard.summaryPreferences
  const steps = dashboard.setup?.steps ?? []
  const completeSteps = steps.filter((step) => step.status === 'complete').length
  const displayName = account?.firstName?.trim() || dashboard.account?.displayName?.split(' ')[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const now = new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric' }).format(new Date())

  return <div className="parent-dashboard-page">
    <div className="parent-welcome-row">
      <div><p className="parent-eyebrow">{now} <span className="sample-pill">ACCOUNT SETUP</span></p><h1>{greeting}{displayName ? `, ${displayName}` : ''}!</h1><p>Your live account and integration setup at a glance.</p></div>
      <div className="welcome-date-card"><span className="welcome-date-icon"><Check size={18} /></span><span><small>REQUIRED SETUP</small><b>{dashboard.setup?.complete ? 'Complete' : 'In progress'}</b></span></div>
    </div>

    {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
    <section className="dashboard-overview-grid" aria-label="Live ParentSOS account overview">
      <article className="parent-panel dashboard-overview-card">
        <div className="preference-section-heading"><span className="preference-icon"><Home size={18} /></span><div><h2>{household?.name || 'Household'}</h2><p>{household?.role ? `${humanize(household.role)} access` : 'No household joined'}</p></div></div>
        {household?.id ? <>
          <div className="dashboard-metric"><span>Family members</span><b>{household.familyMemberCount}</b></div>
          <div className="dashboard-metric"><span>Co-parent</span><b>{household.role === 'coparent' ? 'Connected' : humanize(household.coParent?.membershipStatus || 'not_joined')}</b></div>
          {household.coParent?.latestInvitation && <p className="dashboard-detail">Latest invitation: {humanize(household.coParent.latestInvitation.status)} · expires {formatDate(household.coParent.latestInvitation.expiresAt) || 'date unavailable'}</p>}
          <Link to="/parent/family" className="summary-link">Manage household <ArrowRight size={14} /></Link>
        </> : <><p className="dashboard-empty-copy">Create a household or accept an invitation to join one.</p><Link to="/parent/family" className="summary-link">Open Family <ArrowRight size={14} /></Link></>}
      </article>

      <article className="parent-panel dashboard-overview-card">
        <div className="preference-section-heading"><span className="preference-icon"><Link2 size={18} /></span><div><h2>Connected accounts</h2><p>Provider connection and selection status</p></div></div>
        <div className="dashboard-provider-block"><div className="dashboard-metric"><span><Mail size={14} /> Gmail</span><b>{gmail.connectedAccountCount} connected</b></div><p>{gmail.reconnectRequiredCount ? `${gmail.reconnectRequiredCount} need reconnecting · ` : ''}{gmail.selectedSenderCount} senders · {gmail.selectedLabelCount} labels selected</p><small>Source selection: {humanize(gmail.sourceSelectionStatus)}</small></div>
        <div className="dashboard-provider-block"><div className="dashboard-metric"><span><CalendarDays size={14} /> Google Calendar</span><b>{calendar.connectedAccountCount} connected</b></div><p>{calendar.reconnectRequiredCount ? `${calendar.reconnectRequiredCount} need reconnecting · ` : ''}{calendar.selectedCalendarCount} calendars selected</p><small>Calendar setup: {humanize(calendar.setupStatus)}</small></div>
        <Link to="/parent/accounts" className="summary-link">Manage connections <ArrowRight size={14} /></Link>
      </article>

      <article className="parent-panel dashboard-overview-card">
        <div className="preference-section-heading"><span className="preference-icon"><SlidersHorizontal size={18} /></span><div><h2>Summary preferences</h2><p>{summary.configured ? 'Saved for your account' : 'Using default preferences'}</p></div></div>
        <div className="dashboard-metric"><span>Frequency</span><b>{humanize(summary.frequency)}</b></div>
        <div className="dashboard-metric"><span>Delivery preference</span><b>{summary.enabled ? `${summary.deliveryTime} · ${summary.timeZone}` : 'Disabled'}</b></div>
        {summary.frequency === 'weekly' && summary.weeklyDay && <p className="dashboard-detail">Weekly day: {humanize(summary.weeklyDay)}</p>}
        <p className="dashboard-detail">{summary.deliverySchedulingActive ? `Next: ${formatDate(summary.nextSummaryAt) || 'not available'}` : `${summary.configured ? 'Preferences are saved' : 'Backend defaults are shown'}, but summary delivery is not active.`}</p>
        <Link to="/parent/preferences" className="summary-link">Edit preferences <ArrowRight size={14} /></Link>
      </article>
    </section>

    <section className="parent-panel setup-panel dashboard-setup-panel">
      <div className="setup-progress"><span className="setup-icon"><UsersRound size={18} /></span><div><p className="parent-eyebrow">SETUP PROGRESS</p><h2>{completeSteps} of {steps.length} setup steps complete</h2><p>Statuses below are returned by your ParentSOS account.</p></div><span className="setup-progress-count">{completeSteps}<small>of {steps.length}</small></span></div>
      <div className="dashboard-step-list">
        {steps.map((step) => {
          const destination = setupLinks[step.navigationId]
          const content = <><span className={`dashboard-step-status status-${step.status}`}>{humanize(setupLabels[step.status] || step.status)}</span><span><b>{step.title}</b><small>{step.required ? 'Required' : 'Optional'}{step.actionable ? ' · Action available' : ''}</small></span><ArrowRight size={15} /></>
          return destination && step.actionable
            ? <Link className="dashboard-step" to={destination} key={step.id}>{content}</Link>
            : <div className="dashboard-step" key={step.id}>{content}</div>
        })}
      </div>
      {dashboard.setup?.incompleteSteps?.length > 0 && <div className="dashboard-incomplete"><b>Actionable incomplete steps</b><ul>{dashboard.setup.incompleteSteps.map((step) => <li key={step.id}>{step.title}</li>)}</ul></div>}
    </section>

    <section className="parent-panel dashboard-activity-panel">
      <div className="parent-panel-heading compact-heading"><div><p className="parent-eyebrow">LIVE DATA AVAILABILITY</p><h2>Family updates</h2></div><span className="attention-shield"><Bell size={18} /></span></div>
      <div className="dashboard-activity-grid">
        {activitySections.map(([key, title]) => {
          const section = dashboard.sections?.[key]
          const available = Boolean(section?.status) && section.status !== 'not_implemented'
          return <article className="dashboard-activity-item" key={key}>
            <span className="dashboard-activity-icon"><CircleAlert size={15} /></span>
            <div><b>{title}</b><p>{available ? `${section.items?.length ?? 0} items available` : section?.status === 'not_implemented' ? 'Not available yet — this backend section is not implemented.' : 'This section status was not returned.'}</p></div>
          </article>
        })}
      </div>
      <p className="demo-footnote">Calendar events are read-only and can be viewed after selecting calendars in <Link to="/parent/accounts">Connected Accounts</Link>. No sample activity is displayed as live data here.</p>
    </section>
  </div>
}
