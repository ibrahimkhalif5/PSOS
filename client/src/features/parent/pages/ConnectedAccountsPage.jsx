import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router-dom'
import { CalendarDays, ChevronDown, ChevronRight, Mail, Search, ShieldCheck, Unplug } from 'lucide-react'
import { getGmailAuthorizationUrl, listGmailConnections, searchGmailSenders, listGmailLabels, getGmailPreferences, saveGmailPreferences, disconnectGmail } from '../services/gmailService'
import { getCalendarAuthorizationUrl, listCalendarConnections, listAvailableCalendars, getSelectedCalendarIds, saveSelectedCalendarIds, disconnectCalendar } from '../services/calendarService'
import { LegalPolicyTrigger } from '../../../components/legal/LegalPolicyDialog'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { showError, showLoading, showWarning, updateToast } from '../../../components/ui/notifications/toastService'
import { getOAuthCallbackFailureMessage, getOAuthPopupClosedMessage } from '../services/oauthMessages'
import { launchOAuthPopup } from '../services/oauthPopup'
import { OAuthRecoveryActions } from '../components/OAuthRecoveryActions'

const providers = [
  {
    id: 'gmail',
    name: 'Gmail',
    icon: Mail,
    description: 'Connect Gmail to discover email senders and labels for your family information.',
    transparency: 'Read-only access. Automated email processing is not currently available.',
    optionalSetup: true,
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    icon: CalendarDays,
    description: 'Connect Google Calendar to view selected events and, if you choose, create or update timed events.',
    transparency: 'Reading is separate from optional event-write permission. ParentSOS never sends invitations or deletes events.',
    optionalSetup: true,
  },
]

function describeError(error, provider) {
  if (error.status === 401) return 'Your session has expired. Sign in again and retry.'
  if (error.status === 403) return `We couldn't update your ${provider} connection. Check your account access and try again.`
  if (error.status === 404) return 'This connection is no longer available. Refresh the page to see current connections.'
  if (error.status === 409) return 'Reconnect this Google account, then try again.'
  if (error.status === 429) return 'Google is temporarily unavailable. Wait a moment and try again.'
  if (error.status === 502) return `Google ${provider} could not be reached. Try again shortly.`
  if (error.status === 503) return `${provider} isn’t available to connect right now. Please try again later.`
  return `We couldn't update your ${provider} connection. Please try again.`
}

function connectionStamp(connection) {
  return `${connection.status}:${connection.updatedAt || ''}`
}

function hasConnectionChanged(before, connections) {
  return connections.find((connection) => (
    !before.has(connection.id) ||
    before.get(connection.id) !== connectionStamp(connection)
  ))
}

export default function ConnectedAccountsPage() {
  const navigate = useNavigate()
  const { openLegalPolicy } = useOutletContext() || {}
  const [gmailConnections, setGmailConnections] = useState([])
  const [calendarConnections, setCalendarConnections] = useState([])
  const [gmailDetails, setGmailDetails] = useState({})
  const [calendarDetails, setCalendarDetails] = useState({})
  const [consents, setConsents] = useState({ gmail: false, calendar: false })
  const [expanded, setExpanded] = useState({})
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [connectBusy, setConnectBusy] = useState('')
  const [connectMessage, setConnectMessage] = useState('')
  const [authorizationRecovery, setAuthorizationRecovery] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [busyAction, setBusyAction] = useState(false)
  const mounted = useRef(false)
  const oauthPopup = useRef(null)
  const searchSequence = useRef(new Map())

  const refreshConnections = useCallback(async () => {
    try {
      const [gmail, calendar] = await Promise.all([listGmailConnections(), listCalendarConnections()])
      if (mounted.current) {
        setGmailConnections(gmail)
        setCalendarConnections(calendar)
        setPageError('')
      }
      return { gmail, calendar }
    } catch (error) {
      const message = describeError(error, 'Google account')
      if (mounted.current) {
        setPageError(message)
        showError('Connected Accounts Could Not Be Loaded', message, { id: 'connected-accounts-load-error' })
      }
      throw error
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    refreshConnections().catch(() => {})
    return () => {
      mounted.current = false
      oauthPopup.current?.cancel()
    }
  }, [refreshConnections])

  function updateGmailDetail(id, update) {
    setGmailDetails((current) => ({
      ...current,
      [id]: typeof update === 'function' ? update(current[id] || {}) : { ...(current[id] || {}), ...update },
    }))
  }

  function updateCalendarDetail(id, update) {
    setCalendarDetails((current) => ({
      ...current,
      [id]: typeof update === 'function' ? update(current[id] || {}) : { ...(current[id] || {}), ...update },
    }))
  }

  function markReconnectRequired(provider, connectionId) {
    if (provider === 'gmail') {
      setGmailConnections((current) => current.map((item) => item.id === connectionId ? { ...item, status: 'reconnect_required' } : item))
    } else {
      setCalendarConnections((current) => current.map((item) => item.id === connectionId ? { ...item, status: 'reconnect_required' } : item))
    }
  }

  async function openGmailDetails(connection) {
    const current = gmailDetails[connection.id]
    setExpanded((value) => ({ ...value, [`gmail:${connection.id}`]: !value[`gmail:${connection.id}`] }))
    if (current?.loaded || current?.loading) return
    updateGmailDetail(connection.id, { loading: true, error: '' })
    const [preferencesResult, labelsResult] = await Promise.allSettled([
      getGmailPreferences(connection.id),
      listGmailLabels(connection.id),
    ])
    if (!mounted.current) return
    const preferences = preferencesResult.status === 'fulfilled'
      ? preferencesResult.value
      : { senderEmails: [], labelIds: [], connectionStatus: connection.status }
    const error = preferencesResult.status === 'rejected'
      ? describeError(preferencesResult.reason, 'Gmail')
      : labelsResult.status === 'rejected'
        ? describeError(labelsResult.reason, 'Gmail')
        : ''
    if (labelsResult.status === 'rejected' && labelsResult.reason.status === 409) markReconnectRequired('gmail', connection.id)
    updateGmailDetail(connection.id, {
      loading: false,
      loaded: preferencesResult.status === 'fulfilled',
      preferences,
      labels: labelsResult.status === 'fulfilled' ? labelsResult.value : [],
      error,
    })
  }

  async function openCalendarDetails(connection) {
    const current = calendarDetails[connection.id]
    setExpanded((value) => ({ ...value, [`calendar:${connection.id}`]: !value[`calendar:${connection.id}`] }))
    if (current?.loaded || current?.loading) return
    updateCalendarDetail(connection.id, { loading: true, error: '' })
    const [calendarsResult, selectedResult] = await Promise.allSettled([
      listAvailableCalendars(connection.id),
      getSelectedCalendarIds(connection.id),
    ])
    if (!mounted.current) return
    const error = calendarsResult.status === 'rejected'
      ? describeError(calendarsResult.reason, 'Calendar')
      : selectedResult.status === 'rejected'
        ? describeError(selectedResult.reason, 'Calendar')
        : ''
    if (calendarsResult.status === 'rejected' && calendarsResult.reason.status === 409) markReconnectRequired('calendar', connection.id)
    updateCalendarDetail(connection.id, {
      loading: false,
      loaded: calendarsResult.status === 'fulfilled' && selectedResult.status === 'fulfilled',
      calendars: calendarsResult.status === 'fulfilled' ? calendarsResult.value : [],
      selectedIds: selectedResult.status === 'fulfilled' ? selectedResult.value : [],
      error,
    })
  }

  async function searchSenders(connectionId, event, pageToken) {
    event?.preventDefault()
    const detail = gmailDetails[connectionId] || {}
    const search = detail.senderQuery || ''
    const sequence = (searchSequence.current.get(`senders:${connectionId}`) || 0) + 1
    searchSequence.current.set(`senders:${connectionId}`, sequence)
    updateGmailDetail(connectionId, {
      senderLoading: true,
      senderError: '',
      ...(pageToken ? {} : { senders: [], nextPageToken: '' }),
    })
    try {
      const result = await searchGmailSenders(connectionId, { search, limit: 25, pageToken })
      if (!mounted.current || searchSequence.current.get(`senders:${connectionId}`) !== sequence) return
      updateGmailDetail(connectionId, (current) => ({
        ...current,
        senderLoading: false,
        senders: pageToken ? [...(current.senders || []), ...result.senders] : result.senders,
        nextPageToken: result.nextPageToken || '',
      }))
    } catch (error) {
      if (!mounted.current || searchSequence.current.get(`senders:${connectionId}`) !== sequence) return
      if (error.status === 409) markReconnectRequired('gmail', connectionId)
      updateGmailDetail(connectionId, {
        senderLoading: false,
        senderError: describeError(error, 'Gmail'),
        ...(error.code === 'INVALID_GMAIL_PAGE_TOKEN' ? { senders: [], nextPageToken: '' } : {}),
      })
    }
  }

  async function searchLabels(connectionId, event) {
    event.preventDefault()
    const detail = gmailDetails[connectionId] || {}
    const sequence = (searchSequence.current.get(`labels:${connectionId}`) || 0) + 1
    searchSequence.current.set(`labels:${connectionId}`, sequence)
    updateGmailDetail(connectionId, { labelsLoading: true, labelsError: '', labels: [] })
    try {
      const labels = await listGmailLabels(connectionId, detail.labelQuery || '')
      if (!mounted.current || searchSequence.current.get(`labels:${connectionId}`) !== sequence) return
      updateGmailDetail(connectionId, { labels, labelsLoading: false })
    } catch (error) {
      if (!mounted.current || searchSequence.current.get(`labels:${connectionId}`) !== sequence) return
      if (error.status === 409) markReconnectRequired('gmail', connectionId)
      updateGmailDetail(connectionId, { labelsLoading: false, labelsError: describeError(error, 'Gmail') })
    }
  }

  function toggleGmailSelection(connectionId, field, value) {
    updateGmailDetail(connectionId, (current) => {
      const currentValues = current.preferences?.[field] || []
      const selected = currentValues.includes(value)
      if (!selected && currentValues.length >= 100) {
        return { ...current, preferenceError: 'You can select up to 100 senders or labels.' }
      }
      return {
        ...current,
        preferenceError: '',
        preferences: {
          ...current.preferences,
          [field]: selected ? currentValues.filter((entry) => entry !== value) : [...currentValues, value],
        },
      }
    })
  }

  async function saveGmailSelection(connectionId) {
    const detail = gmailDetails[connectionId]
    if (!detail?.preferences) return
    updateGmailDetail(connectionId, { saving: true, preferenceError: '' })
    const toastId = showLoading('Saving Gmail sources…', 'Updating your selected senders and labels.')
    try {
      const preferences = await saveGmailPreferences(connectionId, {
        senderEmails: detail.preferences.senderEmails,
        labelIds: detail.preferences.labelIds,
      })
      if (!mounted.current) return
      updateGmailDetail(connectionId, { preferences, saving: false })
      updateToast(toastId, 'success', 'Gmail Sources Saved', 'Your selected senders and labels were saved.')
    } catch (error) {
      const message = describeError(error, 'Gmail')
      if (error.status === 409) markReconnectRequired('gmail', connectionId)
      if (mounted.current) updateGmailDetail(connectionId, { saving: false, preferenceError: message })
      updateToast(toastId, 'error', 'Gmail Sources Could Not Be Saved', message)
    }
  }

  function toggleCalendarSelection(connectionId, calendarId) {
    updateCalendarDetail(connectionId, (current) => {
      const selectedIds = current.selectedIds || []
      const selected = selectedIds.includes(calendarId)
      if (!selected && selectedIds.length >= 100) return { ...current, error: 'You can select up to 100 calendars.' }
      return {
        ...current,
        error: '',
        selectedIds: selected ? selectedIds.filter((id) => id !== calendarId) : [...selectedIds, calendarId],
      }
    })
  }

  async function saveCalendarSelection(connectionId) {
    const detail = calendarDetails[connectionId]
    if (!detail) return
    updateCalendarDetail(connectionId, { saving: true, error: '' })
    const toastId = showLoading('Saving calendar selection…', 'Updating selected calendars.')
    try {
      const selectedIds = await saveSelectedCalendarIds(connectionId, detail.selectedIds || [])
      if (!mounted.current) return
      updateCalendarDetail(connectionId, { selectedIds, saving: false })
      updateToast(toastId, 'success', 'Calendars Saved', 'Your selected calendars were saved.')
      setCalendarConnections((current) => current.map((item) => item.id === connectionId ? { ...item, selectedCalendarIds: selectedIds } : item))
    } catch (error) {
      const message = describeError(error, 'Calendar')
      if (error.status === 409) markReconnectRequired('calendar', connectionId)
      if (mounted.current) updateCalendarDetail(connectionId, { saving: false, error: message })
      updateToast(toastId, 'error', 'Calendars Could Not Be Saved', message)
    }
  }

  async function connectProvider(provider) {
    if (!consents[provider] || connectBusy) return
    setAuthorizationRecovery(null)
    setConnectMessage('')
    const source = provider === 'gmail' ? gmailConnections : calendarConnections
    const before = new Map(source.map((connection) => [
      connection.id,
      connectionStamp(connection),
    ]))
    const url = provider === 'gmail' ? getGmailAuthorizationUrl() : getCalendarAuthorizationUrl()
    const flow = launchOAuthPopup({
      url,
      provider,
      verifyCompletion: async () => {
        const connections = provider === 'gmail'
          ? await listGmailConnections()
          : await listCalendarConnections()
        const changed = hasConnectionChanged(before, connections)
        return Boolean(changed?.status === 'connected')
      },
    })
    if (!flow.opened) {
      if (flow.reason === 'busy') {
        setConnectMessage('Another authorization window is already open. Finish or close it before starting another.')
        return
      }
      const message = 'The authorization window was blocked. Allow pop-ups for ParentSOS and try again.'
      setConnectMessage(message)
      setAuthorizationRecovery({ provider, canSkip: providers.find((item) => item.id === provider)?.optionalSetup === true })
      return
    }
    oauthPopup.current = flow
    setConnectBusy(provider)
    setConnectMessage(`Complete ${provider === 'gmail' ? 'Gmail' : 'Google Calendar'} authorization in the pop-up. We’ll let you know when it’s connected.`)
    try {
      const outcome = await flow.result
      if (!mounted.current) return
      if (outcome.status === 'cancelled') {
        const code = provider === 'gmail' ? 'GMAIL_AUTHORIZATION_CANCELLED' : 'CALENDAR_AUTHORIZATION_CANCELLED'
        const message = getOAuthCallbackFailureMessage(provider, { code })
        setConnectMessage(message)
        setAuthorizationRecovery({ provider, canSkip: providers.find((item) => item.id === provider)?.optionalSetup === true })
        showWarning('Authorization not completed', message)
        return
      }

      const latest = await refreshConnections()
      const latestConnections = provider === 'gmail' ? latest.gmail : latest.calendar
      const changed = hasConnectionChanged(before, latestConnections)
      const connectedUpdate = changed?.status === 'connected' ? changed : undefined
      if (outcome.status === 'success' || connectedUpdate) {
        const connected = connectedUpdate ||
          latestConnections.find((item) => item.status === 'connected')
        setConnectMessage('Authorization completed. Your connection status has been refreshed.')
        if (connected) {
          updateToast(
            'parentsos-oauth-complete',
            'success',
            'Google Account Connected',
            `${connected.email} is connected.`,
          )
        } else {
          showWarning('Authorization completed', 'Refresh Connected Accounts to review the latest status.')
        }
      } else if (outcome.status === 'failure') {
        const message = getOAuthCallbackFailureMessage(provider, { code: outcome.code })
        setConnectMessage(message)
        setAuthorizationRecovery({ provider, canSkip: providers.find((item) => item.id === provider)?.optionalSetup === true })
        if (outcome.code?.endsWith('_AUTHORIZATION_CANCELLED')) {
          showWarning('Authorization not completed', message, { id: 'parentsos-oauth-incomplete' })
        } else {
          showError('Authorization could not be completed', message)
        }
      } else {
        const popupClosed = outcome.status === 'closed'
        const message = getOAuthPopupClosedMessage(
          provider,
          popupClosed,
          'connect',
          outcome.status === 'timeout',
        )
        setConnectMessage(message)
        setAuthorizationRecovery({ provider, canSkip: providers.find((item) => item.id === provider)?.optionalSetup === true })
        showWarning('Authorization not completed', message)
      }
    } catch (error) {
      if (mounted.current) {
        const message = describeError(error, provider === 'gmail' ? 'Gmail' : 'Calendar')
        setConnectMessage(message)
        setAuthorizationRecovery({ provider, canSkip: providers.find((item) => item.id === provider)?.optionalSetup === true })
        showError('Authorization could not be completed', message)
      }
    } finally {
      if (oauthPopup.current === flow) oauthPopup.current = null
      if (mounted.current) setConnectBusy('')
    }
  }

  async function disconnectConfirmed() {
    if (!confirmation) return
    const { provider, connection } = confirmation
    setBusyAction(true)
    const toastId = showLoading('Disconnecting account…', 'Removing the saved connection.')
    try {
      if (provider === 'gmail') await disconnectGmail(connection.id)
      else await disconnectCalendar(connection.id)
      updateToast(toastId, 'success', `${provider === 'gmail' ? 'Gmail' : 'Calendar'} Disconnected`, 'The saved connection was removed.')
      setGmailDetails((current) => { const next = { ...current }; delete next[connection.id]; return next })
      setCalendarDetails((current) => { const next = { ...current }; delete next[connection.id]; return next })
      await refreshConnections()
    } catch (error) {
      const message = describeError(error, provider === 'gmail' ? 'Gmail' : 'Calendar')
      updateToast(toastId, 'error', 'Account Could Not Be Disconnected', message)
      setPageError(message)
    } finally {
      setBusyAction(false)
      setConfirmation(null)
    }
  }

  return <div className="parent-subpage">
    <div className="parent-page-heading"><div><p className="parent-eyebrow">ACCOUNT CONNECTIONS</p><h1>Connected accounts</h1><p>Choose which Google services you want to connect.</p></div></div>
    {pageError && <p className="parent-form-message is-error" role="alert">{pageError} <button type="button" className="text-button" onClick={() => { setLoading(true); setPageError(''); refreshConnections().catch(() => {}) }}>Retry</button></p>}
    {connectMessage && <p className="parent-inline-notice" role="status">{connectMessage}</p>}
    {authorizationRecovery && <OAuthRecoveryActions
      canSkip={authorizationRecovery.canSkip}
      busy={Boolean(connectBusy) || !consents[authorizationRecovery.provider]}
      onRetry={() => connectProvider(authorizationRecovery.provider)}
      onSkip={() => {
        setAuthorizationRecovery(null)
        setConnectMessage('')
        navigate('/parent/dashboard')
      }}
    />}
    {loading && <p className="parent-inline-notice" role="status">Loading connected accounts…</p>}
    <section className="connected-integrations" aria-label="Google account integrations">{providers.map(({ id, name, icon: Icon, description, transparency }) => {
      const connections = id === 'gmail' ? gmailConnections : calendarConnections
      const isConnecting = connectBusy === id
      const connectedCount = connections.filter((connection) => connection.status === 'connected').length
      const reconnectCount = connections.filter((connection) => connection.status === 'reconnect_required').length
      const statusText = loading ? 'Checking status…' : connectedCount ? `${connectedCount} connected${reconnectCount ? ` · ${reconnectCount} need reconnecting` : ''}` : reconnectCount ? 'Reconnect required' : 'Not connected'
      const statusClass = connectedCount ? 'connected' : reconnectCount ? 'needs-attention' : 'not-connected'
      return <article className="parent-panel integration-card" key={id}>
        <header className="integration-card-header">
          <span className={`account-provider-icon ${id === 'gmail' ? 'gmail-provider' : 'calendar-provider'}`}><Icon size={21} /></span>
          <div className="integration-card-title"><h2>{name}</h2><span className={`account-status ${statusClass}`} role="status"><i />{statusText}</span></div>
        </header>
        <p className="integration-card-description">{description}</p>
        <p className="integration-transparency">{transparency}</p>

        {!loading && connections.length === 0 && <p className="integration-empty">No {name} account connected.</p>}
        {connections.map((connection) => {
          const key = `${id}:${connection.id}`
          const isOpen = Boolean(expanded[key])
          const detail = id === 'gmail' ? gmailDetails[connection.id] : calendarDetails[connection.id]
          const needsReconnect = connection.status === 'reconnect_required'
          return <section className="integration-connection" key={connection.id} aria-label={`${name} account ${connection.email}`}>
              <div className="integration-connection-heading">
               <div className="integration-account-identity"><b>{connection.email}</b><span className={`account-status ${needsReconnect ? 'needs-attention' : 'connected'}`}><i />{needsReconnect ? 'Reconnect required' : 'Connected'}</span>{id === 'calendar' && !needsReconnect && <small className="calendar-permission-status">{connection.canWriteEvents ? 'Optional event changes enabled' : 'Event changes need optional permission'}</small>}</div>
              <div className="integration-connection-actions">
                {needsReconnect && <button className="account-action" type="button" disabled={Boolean(connectBusy) || !consents[id]} onClick={() => connectProvider(id)}>{isConnecting ? 'Connecting…' : 'Reconnect'}</button>}
                <button className="account-action" type="button" disabled={busyAction} onClick={() => setConfirmation({ provider: id, connection })}><Unplug size={13} /> Disconnect</button>
              </div>
            </div>
            <button className="integration-detail-toggle" type="button" aria-expanded={isOpen} aria-controls={`integration-details-${id}-${connection.id}`} onClick={() => id === 'gmail' ? openGmailDetails(connection) : openCalendarDetails(connection)}>
              {id === 'gmail' ? 'Manage senders and labels' : `Manage calendars · ${connection.selectedCalendarIds?.length || 0} selected`}{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            </button>
            {isOpen && <div className="integration-details" id={`integration-details-${id}-${connection.id}`}>
              {detail?.loading && <p className="parent-inline-notice" role="status">Loading {id === 'gmail' ? 'Gmail sources' : 'calendars'}…</p>}
              {detail?.error && <p className="parent-form-message is-error" role="alert">{detail.error}</p>}
              {id === 'gmail' && !detail?.loading && detail && <>
                <p className="integration-selection-count">{detail.preferences?.senderEmails?.length || 0} senders · {detail.preferences?.labelIds?.length || 0} labels selected</p>
                <form className="integration-search-form" onSubmit={(event) => searchSenders(connection.id, event)}>
                  <label htmlFor={`sender-search-${connection.id}`}>Find senders</label><div><input id={`sender-search-${connection.id}`} type="search" value={detail.senderQuery || ''} maxLength={100} onChange={(event) => updateGmailDetail(connection.id, { senderQuery: event.target.value })} placeholder="Search by name or email" /><button className="account-action" type="submit" disabled={detail.senderLoading}><Search size={13} /> Search</button></div>
                </form>
                {detail.senderError && <p className="parent-form-message is-error" role="alert">{detail.senderError}</p>}
                {detail.senderLoading && <p className="integration-loading" role="status">Searching senders…</p>}
                {detail.senders?.length > 0 && <div className="integration-choice-list" aria-label="Gmail senders">{detail.senders.map((sender) => <label key={sender.email}><input type="checkbox" checked={detail.preferences?.senderEmails?.includes(sender.email) || false} disabled={detail.saving} onChange={() => toggleGmailSelection(connection.id, 'senderEmails', sender.email)} /><span><b>{sender.name}</b><small>{sender.email}</small></span></label>)}</div>}
                {!detail.senderLoading && detail.senders?.length === 0 && <p className="integration-empty-detail">Search to discover sender addresses available for selection.</p>}
                {detail.nextPageToken && <button className="account-action integration-load-more" type="button" disabled={detail.senderLoading} onClick={() => searchSenders(connection.id, null, detail.nextPageToken)}>Load more senders</button>}
                <form className="integration-search-form" onSubmit={(event) => searchLabels(connection.id, event)}>
                  <label htmlFor={`label-search-${connection.id}`}>Find Gmail labels</label><div><input id={`label-search-${connection.id}`} type="search" value={detail.labelQuery || ''} maxLength={100} onChange={(event) => updateGmailDetail(connection.id, { labelQuery: event.target.value })} placeholder="Filter labels by name" /><button className="account-action" type="submit" disabled={detail.labelsLoading}><Search size={13} /> Search</button></div>
                </form>
                {detail.labelsError && <p className="parent-form-message is-error" role="alert">{detail.labelsError}</p>}
                {detail.labelsLoading && <p className="integration-loading" role="status">Loading labels…</p>}
                {detail.labels?.length > 0 && <div className="integration-choice-list" aria-label="Gmail labels">{detail.labels.map((label) => <label key={label.id}><input type="checkbox" checked={detail.preferences?.labelIds?.includes(label.id) || false} disabled={detail.saving} onChange={() => toggleGmailSelection(connection.id, 'labelIds', label.id)} /><span><b>{label.name}</b><small>{label.messagesUnread === undefined ? label.id : `${label.messagesUnread} unread`}</small></span></label>)}</div>}
                {detail.preferenceError && <p className="parent-form-message is-error" role="alert">{detail.preferenceError}</p>}
                <button className="button small-parent-button" type="button" disabled={detail.saving || connection.status !== 'connected'} onClick={() => saveGmailSelection(connection.id)}>{detail.saving ? 'Saving…' : 'Save Gmail selections'}</button>
              </>}
              {id === 'calendar' && !detail?.loading && detail && <>
                <p className="integration-empty-detail">Select calendars for viewing upcoming family events.</p>
                {detail.calendars?.length > 0 ? <div className="integration-choice-list" aria-label="Available calendars">{detail.calendars.map((calendar) => <label key={calendar.id}><input type="checkbox" checked={detail.selectedIds?.includes(calendar.id) || false} disabled={detail.saving} onChange={() => toggleCalendarSelection(connection.id, calendar.id)} /><span><b>{calendar.summary}{calendar.primary ? ' · Primary' : ''}</b><small>{calendar.timeZone || calendar.accessRole || calendar.id}</small></span></label>)}</div> : <p className="integration-empty-detail">No readable calendars were returned.</p>}
                {detail.error && <p className="parent-form-message is-error" role="alert">{detail.error}</p>}
                <button className="button small-parent-button" type="button" disabled={detail.saving || connection.status !== 'connected'} onClick={() => saveCalendarSelection(connection.id)}>{detail.saving ? 'Saving…' : 'Save calendar selection'}</button>
              </>}
            </div>}
          </section>
        })}

        <label className="integration-consent"><input type="checkbox" checked={consents[id]} disabled={Boolean(connectBusy)} onChange={(event) => setConsents((current) => ({ ...current, [id]: event.target.checked }))} /><span>I agree to continue to Google and review its requested permissions.</span></label>
        <button type="button" className="button small-parent-button integration-connect-button" disabled={!consents[id] || Boolean(connectBusy)} onClick={() => connectProvider(id)}><ShieldCheck size={15} /> {isConnecting ? 'Waiting for Google…' : connections.length ? `Connect another ${name} account` : `Connect ${name}`}</button>
      </article>
    })}</section>
    <p className="integration-privacy-link"><LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>Read our Privacy Policy</LegalPolicyTrigger></p>
    <ConfirmDialog
      className="parent-glass-dialog"
      open={Boolean(confirmation)}
      onOpenChange={(open) => { if (!open && !busyAction) setConfirmation(null) }}
      eyebrow="Disconnect account"
      title={`Disconnect ${confirmation?.connection?.email || 'this account'}?`}
      description="ParentSOS will remove its saved connection. Any future access requires authorization again."
      confirmText={busyAction ? 'Disconnecting…' : 'Disconnect'}
      cancelText="Keep connected"
      variant="destructive"
      onConfirm={disconnectConfirmed}
      isLoading={busyAction}
    />
  </div>
}
