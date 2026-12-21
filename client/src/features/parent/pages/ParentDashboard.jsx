import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { ArrowRight, Bell, CalendarDays, CircleAlert, Clock3, Link2, Mail, SlidersHorizontal, UsersRound, X } from 'lucide-react'
import { getDashboardData } from '../services/dashboardService'
import { disconnectCalendar, listCalendarConnections } from '../services/calendarService'
import { listFamilyMembers } from '../services/familyMemberService'
import { disconnectGmail, listGmailConnections } from '../services/gmailService'
import { getHouseholdInvitationStatus } from '../services/invitationService'
import { getDashboardPresentation, getMemberInitials } from '../services/dashboardPresentation'
import { showError, showLoading, updateToast } from '../../../components/ui/notifications/toastService'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import FamilyInsights from '../components/FamilyInsights'
import './ParentDashboard.css'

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

function formatDashboardDate(value) {
  if (!value) return 'date unavailable'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'date unavailable' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

export function DashboardStatGrid({ presentation }) {
  return <section className="dashboard-stat-grid" aria-label="Family space overview">
    <article className="dashboard-stat-card">
      <span className="dashboard-stat-icon"><UsersRound size={23} aria-hidden="true" /></span>
      <b>{presentation.familyMemberCount}</b>
      <span>Family members</span>
    </article>
    <article className="dashboard-stat-card">
      <span className="dashboard-stat-icon is-teal"><Link2 size={23} aria-hidden="true" /></span>
      <b>{presentation.connectedAccountCount}</b>
      <span>Connected accounts</span>
    </article>
    <article className="dashboard-stat-card dashboard-setup-stat">
      <span className="dashboard-stat-icon"><SlidersHorizontal size={23} aria-hidden="true" /></span>
      <span className="dashboard-setup-ring" style={{ '--setup-progress': `${presentation.setupPercent}%` }} role="img" aria-label={`${presentation.setupPercent}% setup progress; ${presentation.completeSteps} of ${presentation.totalSteps} setup steps complete`}>
        <span>{presentation.setupPercent}<small>%</small></span>
      </span>
      <b>{presentation.completeSteps} of {presentation.totalSteps}</b>
      <span>Your setup progress</span>
    </article>
  </section>
}

export function DashboardOpeningSections({ presentation, dashboard, refreshKey }) {
  return <>
    <DashboardStatGrid presentation={presentation} />
    <FamilyInsights dashboard={dashboard} refreshKey={refreshKey} />
  </>
}

export function DashboardWelcome({ presentation }) {
  return <div>
    <p className="parent-eyebrow">YOUR FAMILY SPACE</p>
    <h1>{presentation.greeting}{presentation.displayName ? `, ${presentation.displayName}` : ''}! <span className="dashboard-greeting-wave" aria-hidden="true">👋</span></h1>
    <p>Here’s what’s happening in <strong>{presentation.householdName}</strong>.</p>
  </div>
}

export function DashboardHouseholdPanel({ householdId, presentation, familyMemberState, invitationDetails, onRetry }) {
  return <section className="parent-panel dashboard-members-panel" aria-labelledby="dashboard-members-title">
    <div className="parent-panel-heading compact-heading">
      <div className="dashboard-section-title"><span className="dashboard-section-icon"><UsersRound size={22} aria-hidden="true" /></span><div><h2 id="dashboard-members-title">Household members</h2><p>{presentation.householdName}</p></div></div>
      <Link className="dashboard-invite-link" to="/parent/family"><UsersRound size={17} aria-hidden="true" /> Invite</Link>
    </div>
    {!householdId
      ? <p className="dashboard-empty-copy">Create or join a household to see its members. <Link to="/parent/family">Open Household</Link></p>
      : <>
        <div className="dashboard-household-list" role="list" aria-label="Household account members">
          {presentation.householdMembers.map((member) => {
            const isCoParent = !member.currentAccount && member.role.toLowerCase() === 'co-parent'
            const invitationStatus = isCoParent && invitationDetails?.status
              ? humanize(invitationDetails.status)
              : member.status
            const destination = member.currentAccount ? '/parent/settings' : '/parent/family'
            return <div role="listitem" key={`${member.role}-${member.name}`}>
              <Link className="dashboard-household-row" to={destination} aria-label={`Open ${member.role} details for ${member.name}`}>
                <span className={`dashboard-household-avatar${member.currentAccount ? ' is-current' : ''}`}>{getMemberInitials(member.name)}</span>
                <span className="dashboard-household-member-main"><b>{member.name}{member.currentAccount ? ' (You)' : ''}</b><small>{member.role}</small></span>
                <span className="dashboard-household-member-status"><span className={`dashboard-member-status status-${invitationStatus.toLowerCase().replaceAll(' ', '-')}`}>{invitationStatus}</span>
                  {isCoParent && invitationDetails?.status === 'pending' && <small className="dashboard-invitation-meta">{invitationDetails.email} · Expires {formatDashboardDate(invitationDetails.expiresAt)}</small>}
                </span>
              </Link>
            </div>
          })}
        </div>
        <div className="dashboard-family-members">
          <div className="dashboard-family-heading"><Link to="/parent/family"><h3>Family members <ArrowRight size={14} aria-hidden="true" /></h3></Link><span>{presentation.familyMemberCount}</span></div>
          {!familyMemberState
            ? <p className="dashboard-detail" role="status">Loading family members…</p>
            : familyMemberState.error
              ? <div className="dashboard-members-error"><p role="alert">Family members could not be loaded.</p><button className="text-button" type="button" onClick={onRetry}>Try again</button></div>
              : familyMemberState.familyMembers.length === 0
                ? <p className="dashboard-empty-copy">No family members have been added yet. <Link to="/parent/family">Add a family member</Link></p>
                : <div className="dashboard-members-table-wrap">
                    <table className="dashboard-family-table">
                      <caption className="sr-only">Family members in {presentation.householdName}</caption>
                      <thead><tr><th scope="col">Name</th><th scope="col">Relationship</th><th scope="col">School</th></tr></thead>
                      <tbody>{familyMemberState.familyMembers.map((member) => <tr key={member.id}>
                        <td data-label="Name"><b>{member.name}</b>{member.nickname && <small>{member.nickname}</small>}</td>
                        <td data-label="Relationship">{member.relationship ? member.relationship[0].toUpperCase() + member.relationship.slice(1) : 'Not specified'}</td>
                        <td data-label="School">{member.school || '—'}</td>
                      </tr>)}</tbody>
                    </table>
                  </div>}
        </div>
      </>}
  </section>
}

const activityRoutes = {
  invitation: '/parent/family',
  calendar: '/parent/calendar',
  gmail: '/parent/accounts',
  preferences: '/parent/preferences',
}

export function DashboardActivityLink({ item, detail = item.detail, status = item.status, tone = item.tone }) {
  const icons = { mail: Mail, calendar: CalendarDays, preferences: SlidersHorizontal }
  const Icon = icons[item.icon] || CircleAlert
  return <Link className="dashboard-activity-row" to={activityRoutes[item.id] || '/parent/dashboard'} aria-label={`Open ${item.title}: ${detail}`}>
    <span className="dashboard-activity-icon"><Icon size={20} aria-hidden="true" /></span>
    <span className="dashboard-activity-copy"><b>{item.title}</b><span>{detail}</span></span>
    <span className={`dashboard-activity-status is-${tone}`}>{status}</span>
  </Link>
}

export function DashboardConnectedAccountRow({ provider, connection, disabled = false, onDisconnect }) {
  const providerName = provider === 'gmail' ? 'Gmail' : 'Google Calendar'
  const connected = connection.status === 'connected'
  return <div className="dashboard-connected-account-row">
    <Link className="dashboard-connected-account-link" to="/parent/accounts" aria-label={`Manage ${providerName} account ${connection.email}`}>
      <span><b>{connection.email}</b><small>{connected ? 'Connected' : 'Reconnect required'}</small></span>
      <span className={`dashboard-connection-dot ${connected ? 'is-connected' : 'is-attention'}`} aria-hidden="true" />
    </Link>
    {connected && <button
      className="dashboard-disconnect-button"
      type="button"
      title={`Disconnect ${providerName} account ${connection.email}`}
      aria-label={`Disconnect ${providerName} account ${connection.email}`}
      disabled={disabled}
      onClick={onDisconnect}
    ><X size={15} aria-hidden="true" /></button>}
  </div>
}

function DashboardRecentActivity({ items, invitationDetails, onConnectionsChanged }) {
  const [connectionSnapshot, setConnectionSnapshot] = useState(null)
  const [connectionAttempt, setConnectionAttempt] = useState(0)
  const [disconnectTarget, setDisconnectTarget] = useState(null)
  const [disconnectBusy, setDisconnectBusy] = useState(false)

  useEffect(() => {
    let active = true
    Promise.all([listGmailConnections(), listCalendarConnections()]).then(([gmail, calendar]) => {
      if (active) setConnectionSnapshot({ gmail, calendar, error: '' })
    }).catch((requestError) => {
      if (active) setConnectionSnapshot({ gmail: [], calendar: [], error: requestError.message || 'Connected account status could not be refreshed.' })
    })
    return () => { active = false }
  }, [connectionAttempt])

  async function disconnectConfirmed() {
    if (!disconnectTarget || disconnectBusy) return
    const { provider, connection } = disconnectTarget
    setDisconnectBusy(true)
    const toastId = showLoading('Disconnecting account…', `Removing ${connection.email} from ParentSOS.`)
    try {
      if (provider === 'gmail') await disconnectGmail(connection.id)
      else await disconnectCalendar(connection.id)
      updateToast(toastId, 'success', `${provider === 'gmail' ? 'Gmail' : 'Calendar'} disconnected`, `${connection.email} was disconnected.`)
      setConnectionSnapshot((current) => current
        ? { ...current, [provider]: current[provider].filter((item) => item.id !== connection.id) }
        : current)
      setConnectionAttempt((value) => value + 1)
      onConnectionsChanged?.()
    } catch (requestError) {
      const message = requestError.status === 401
        ? 'Your session ended. Sign in again and retry.'
        : 'This account could not be disconnected. Please try again.'
      updateToast(toastId, 'error', 'Account Could Not Be Disconnected', message)
    } finally {
      setDisconnectBusy(false)
      setDisconnectTarget(null)
    }
  }

  function renderActivityItem(item) {
    const invitation = item.id === 'invitation' ? invitationDetails : null
    const detail = invitation
      ? `${invitation.email} · expires ${formatDashboardDate(invitation.expiresAt)}`
      : item.detail
    const status = invitation ? humanize(invitation.status) : item.status
    const tone = invitation?.status === 'pending' ? 'pending' : invitation?.status === 'accepted' ? 'connected' : item.tone
    if (item.id !== 'gmail' && item.id !== 'calendar') {
      return <DashboardActivityLink key={item.id} item={item} detail={detail} status={status} tone={tone} />
    }

    const providerConnections = connectionSnapshot?.[item.id] || []
    return <div className="dashboard-provider-activity" key={item.id}>
      <DashboardActivityLink item={item} />
      {providerConnections.map((connection) => <DashboardConnectedAccountRow
        key={connection.id}
        provider={item.id}
        connection={connection}
        disabled={disconnectBusy}
        onDisconnect={() => setDisconnectTarget({ provider: item.id, connection })}
      />)}
    </div>
  }

  return <section className="parent-panel dashboard-activity-panel" aria-labelledby="dashboard-activity-title">
    <div className="parent-panel-heading compact-heading">
      <div className="dashboard-section-title"><span className="dashboard-section-icon"><Clock3 size={22} aria-hidden="true" /></span><div><h2 id="dashboard-activity-title">Recent activity</h2><p>Live connection and household status</p></div></div>
    </div>
    <div className="dashboard-activity-list">
      {items.map(renderActivityItem)}
    </div>
    {connectionSnapshot?.error && <p className="dashboard-connection-error" role="alert">Individual connection actions are unavailable. <button className="text-button" type="button" onClick={() => setConnectionAttempt((value) => value + 1)}>Retry</button></p>}
    <div className="dashboard-activity-footer">
      <Link to="/parent/accounts">Manage connections <ArrowRight size={16} aria-hidden="true" /></Link>
      <Link to="/parent/preferences">Preferences</Link>
    </div>
    <ConfirmDialog
      className="parent-glass-dialog"
      open={Boolean(disconnectTarget)}
      onOpenChange={(open) => { if (!open && !disconnectBusy) setDisconnectTarget(null) }}
      eyebrow="Disconnect account"
      title={`Disconnect ${disconnectTarget?.connection?.email || 'this account'}?`}
      description={`ParentSOS will remove the saved ${disconnectTarget?.provider === 'gmail' ? 'Gmail' : 'Google Calendar'} connection for ${disconnectTarget?.connection?.email || 'this account'}. You can reconnect it later.`}
      confirmText={disconnectBusy ? 'Disconnecting…' : 'Disconnect account'}
      cancelText="Keep connected"
      variant="destructive"
      onConfirm={disconnectConfirmed}
      isLoading={disconnectBusy}
    />
  </section>
}

export default function ParentDashboard() {
  const { account } = useOutletContext() || {}
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [familyMemberAttempt, setFamilyMemberAttempt] = useState(0)
  const [familyMemberSnapshot, setFamilyMemberSnapshot] = useState(null)
  const [invitationSnapshot, setInvitationSnapshot] = useState(null)
  const householdId = dashboard?.household?.id ?? null
  const householdRole = dashboard?.household?.role ?? null
  const latestInvitationId = dashboard?.household?.coParent?.latestInvitation?.id ?? null
  const latestInvitationStatus = dashboard?.household?.coParent?.latestInvitation?.status ?? null

  useEffect(() => {
    let active = true
    getDashboardData().then((data) => {
      if (active) setDashboard(data)
    }).catch((requestError) => {
      if (!active) return
      const message = requestError.status === 401
        ? 'Your session ended. Sign in again to view your family dashboard.'
        : 'Your family dashboard could not load. Check your connection and try again.'
      setError(message)
      showError('Dashboard Could Not Be Loaded', message, { id: 'dashboard-load-error' })
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [attempt])

  useEffect(() => {
    if (!householdId) return undefined
    let active = true
    listFamilyMembers().then((familyMembers) => {
      if (active) setFamilyMemberSnapshot({ householdId, familyMembers, error: '' })
    }).catch((requestError) => {
      if (active) setFamilyMemberSnapshot({ householdId, familyMembers: [], error: requestError.message })
    })
    return () => { active = false }
  }, [householdId, familyMemberAttempt])

  useEffect(() => {
    if (householdRole !== 'owner' || latestInvitationStatus !== 'pending' || !latestInvitationId) return undefined
    let active = true
    getHouseholdInvitationStatus().then((status) => {
      if (!active) return
      const invitation = status.invitations.find((item) => item.id === latestInvitationId)
        || status.invitations.find((item) => item.status === 'pending')
      if (invitation) setInvitationSnapshot({ id: latestInvitationId, invitation })
    }).catch(() => {
      // The dashboard still has the status and expiry included in its summary response.
    })
    return () => { active = false }
  }, [householdRole, latestInvitationId, latestInvitationStatus])

  if (loading && !dashboard) {
    return <div className="parent-dashboard-page"><p className="parent-inline-notice" role="status">Loading your dashboard…</p></div>
  }

  if (error && !dashboard) {
    return <div className="parent-dashboard-page"><div className="parent-page-heading"><div><p className="parent-eyebrow">YOUR FAMILY SPACE</p><h1>Dashboard</h1></div></div><p className="parent-form-message is-error" role="alert">{error}</p><button className="button small-parent-button" type="button" onClick={() => { setLoading(true); setError(''); setAttempt((value) => value + 1) }}>Try again</button></div>
  }

  if (!dashboard) return null

  const presentation = getDashboardPresentation(dashboard, account)
  const steps = dashboard.setup?.steps ?? []
  const familyMemberState = familyMemberSnapshot?.householdId === householdId ? familyMemberSnapshot : null
  const invitationDetails = latestInvitationStatus === 'pending' && invitationSnapshot?.id === latestInvitationId
    ? invitationSnapshot.invitation
    : null

  return <div className="parent-dashboard-page">
    <div className="parent-welcome-row">
      <DashboardWelcome presentation={presentation} />
      <div className="dashboard-date-pill"><CalendarDays size={20} aria-hidden="true" /><time dateTime={new Date().toISOString()}>{presentation.dateLabel}</time></div>
    </div>

    {error && <p className="parent-form-message is-error" role="alert">{error}</p>}
    <DashboardOpeningSections
      presentation={presentation}
      dashboard={dashboard}
      refreshKey={attempt}
    />

    <div className="dashboard-details-grid">
      <DashboardHouseholdPanel
        householdId={householdId}
        presentation={presentation}
        familyMemberState={familyMemberState}
        invitationDetails={invitationDetails}
        onRetry={() => setFamilyMemberAttempt((value) => value + 1)}
      />
      <DashboardRecentActivity
        items={presentation.activityItems}
        invitationDetails={invitationDetails}
        onConnectionsChanged={() => setAttempt((value) => value + 1)}
      />
    </div>

    <section className="parent-panel setup-panel dashboard-setup-panel">
       <div className="setup-progress">
         <span className="setup-icon"><UsersRound size={18} /></span>
         <div>
           <p className="parent-eyebrow">SETUP PROGRESS</p>
           <h2>{presentation.requiredSetupComplete ? 'Required setup complete' : 'Complete required setup'}</h2>
           <p>{presentation.requiredCompleteSteps} of {presentation.requiredTotalSteps} required steps complete.</p>
           <p>{presentation.completeSteps} of {presentation.totalSteps} total setup steps complete. {presentation.requiredSetupComplete ? 'Remaining steps are optional.' : 'Other steps are optional.'}</p>
         </div>
         <span className="setup-progress-count">{presentation.requiredCompleteSteps}<small>of {presentation.requiredTotalSteps}</small></span>
       </div>
      <div className="dashboard-step-list">
        {steps.map((step) => {
          const destination = setupLinks[step.navigationId]
          const content = <><span className={`dashboard-step-status status-${step.status}`}>{humanize(setupLabels[step.status] || step.status)}</span><span><b>{step.title}</b><small>{step.required ? 'Required' : 'Optional'}{step.actionable ? ' · Action available' : ''}</small></span><ArrowRight size={15} /></>
          return destination && step.actionable
            ? <Link className="dashboard-step" to={destination} key={step.id}>{content}</Link>
            : <div className="dashboard-step" key={step.id}>{content}</div>
        })}
      </div>
      {dashboard.setup?.incompleteSteps?.length > 0 && <div className="dashboard-incomplete"><b>{presentation.requiredSetupComplete ? 'Optional next steps' : 'Steps still to complete'}</b><ul>{dashboard.setup.incompleteSteps.map((step) => <li key={step.id}>{step.title}</li>)}</ul></div>}
    </section>

    <section className="parent-panel dashboard-activity-panel">
       <div className="parent-panel-heading compact-heading"><div><p className="parent-eyebrow">FAMILY ACTIVITY</p><h2>Family updates</h2></div><span className="attention-shield"><Bell size={18} /></span></div>
      <div className="dashboard-activity-grid">
        {activitySections.map(([key, title]) => {
          const section = dashboard.sections?.[key]
          const available = Boolean(section?.status) && section.status !== 'not_implemented'
          return <article className="dashboard-activity-item" key={key}>
            <span className="dashboard-activity-icon"><CircleAlert size={15} /></span>
              <div><b>{title}</b><p>{available ? `${section.items?.length ?? 0} items available` : section?.status === 'not_implemented' ? 'This update isn’t available yet.' : 'Check back later for updates.'}</p></div>
          </article>
        })}
      </div>
       <p className="demo-footnote">Selected events are viewable in Calendar. Creating or updating timed events requires optional Google permission and your confirmation. <Link to="/parent/accounts">Manage connections</Link>.</p>
    </section>
  </div>
}
