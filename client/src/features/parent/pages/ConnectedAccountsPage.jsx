// Connected accounts
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useOutletContext } from 'react-router-dom'
import { ArrowRight, CalendarDays, Mail, Plus, ShieldCheck, Unplug } from 'lucide-react'
import {
  getGmailAuthorizationUrl,
  listGmailConnections,
  disconnectGmail,
} from '../services/gmailService'
import {
  getCalendarAuthorizationUrl,
  listCalendarConnections,
  disconnectCalendar,
} from '../services/calendarService'
import { getDashboardData } from '../services/dashboardService'
import { LegalPolicyTrigger } from '../../../components/legal/LegalPolicyDialog'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import {
  showError,
  showLoading,
  showWarning,
  updateToast,
} from '../../../components/ui/notifications/toastService'
import {
  getOAuthCallbackFailureMessage,
  getOAuthPopupClosedMessage,
} from '../services/oauthMessages'
import { launchOAuthPopup } from '../services/oauthPopup'
import { ConnectDetails } from '../components/ConnectDetails'
import {
  ConnectNotice,
  ConnectStart,
  GoogleWaiting,
  ReconnectPanel,
} from '../components/ConnectPanels'
import { GmailSetup } from '../components/GmailSetup'
import { CalendarSetup } from '../components/CalendarSetup'
import { describeConnectionError } from '../services/connectionErrors'
import { connectionDetails, getCheckingLimit } from '../services/connectionSetup'
import { getRequestedConnection } from '../services/accessLost'

const providers = [
  {
    id: 'gmail',
    name: 'Gmail',
    icon: Mail,
    another: 'Connect another Gmail',
  },
  {
    id: 'calendar',
    name: 'Google Calendar',
    icon: CalendarDays,
    another: 'Connect another calendar account',
  },
]

// Header status
function getCardStatus({ connections, loading, loadFailed }) {
  const lost = connections.filter((item) => item.status === 'reconnect_required').length
  const connected = connections.length - lost
  if (!connections.length) {
    if (loading) return { text: 'Checking status…', tone: 'not-connected' }
    if (loadFailed) return { text: 'Couldn’t check', tone: 'not-connected' }
    return { text: 'Not connected', tone: 'not-connected' }
  }
  if (!connected) return { text: 'Needs reconnecting', tone: 'is-problem' }
  if (lost)
    return {
      text: `${connected} connected · ${lost} ${lost === 1 ? 'needs' : 'need'} reconnecting`,
      tone: 'is-problem',
    }
  return {
    text: connected === 1 ? 'Connected' : `${connected} connected`,
    tone: 'connected',
  }
}

// Same colours as My Calendar
function getColorStart(connections, id) {
  const index = connections.findIndex((item) => item.id === id)
  return connections
    .slice(0, index)
    .filter((item) => item.status === 'connected')
    .reduce((total, item) => total + (item.selectedCalendarIds?.length || 0), 0)
}

function connectionStamp(connection) {
  return `${connection.status}:${connection.updatedAt || ''}`
}

function markReconnect(connections, id) {
  return connections.map((item) =>
    item.id === id ? { ...item, status: 'reconnect_required' } : item,
  )
}

function hasConnectionChanged(before, connections) {
  return connections.find(
    (connection) =>
      !before.has(connection.id) ||
      before.get(connection.id) !== connectionStamp(connection),
  )
}

// Start again when a Reconnect link is used
export default function ConnectedAccountsPage() {
  const location = useLocation()
  const reconnect = getRequestedConnection(location.state)
  const [requestKey, setRequestKey] = useState('')
  if (reconnect && location.key !== requestKey) setRequestKey(location.key)
  return <ConnectedAccounts key={requestKey} />
}

function ConnectedAccounts() {
  const navigate = useNavigate()
  const requestedConnection = getRequestedConnection(useLocation().state)
  const { openLegalPolicy } = useOutletContext() || {}
  const [gmailConnections, setGmailConnections] = useState([])
  const [calendarConnections, setCalendarConnections] = useState([])
  const [connectRequest, setConnectRequest] = useState({
    open: Boolean(requestedConnection),
    provider: requestedConnection,
  })
  const [justConnected, setJustConnected] = useState(null)
  const [checkingLimit, setCheckingLimit] = useState('')
  const [loading, setLoading] = useState(true)
  const [pageError, setPageError] = useState('')
  const [loadFailed, setLoadFailed] = useState(false)
  const [connectBusy, setConnectBusy] = useState('')
  const [googleWindowClosed, setGoogleWindowClosed] = useState(false)
  const [notice, setNotice] = useState(null)
  const [confirmation, setConfirmation] = useState(null)
  const [busyAction, setBusyAction] = useState(false)
  const mounted = useRef(false)
  const oauthPopup = useRef(null)

  const refreshConnections = useCallback(async () => {
    try {
      const [gmail, calendar] = await Promise.all([
        listGmailConnections(),
        listCalendarConnections(),
      ])
      if (mounted.current) {
        setGmailConnections(gmail)
        setCalendarConnections(calendar)
        setPageError('')
        setLoadFailed(false)
      }
      return { gmail, calendar }
    } catch (error) {
      const message = describeConnectionError(error, 'Google account')
      if (mounted.current) {
        setPageError(message)
        setLoadFailed(true)
        showError('Connected Accounts Could Not Be Loaded', message, {
          id: 'connected-accounts-load-error',
        })
      }
      throw error
    } finally {
      if (mounted.current) setLoading(false)
    }
  }, [])

  useEffect(() => {
    mounted.current = true
    refreshConnections().catch(() => {})
    // Only the household owner can turn on email checking. If this can't be read, the server still decides.
    getDashboardData()
      .then((dashboard) => {
        if (mounted.current) setCheckingLimit(getCheckingLimit(dashboard))
      })
      .catch(() => {})
    return () => {
      mounted.current = false
      oauthPopup.current?.cancel()
    }
  }, [refreshConnections])

  // Forget the dashboard's Reconnect request once used, so a refresh doesn't open the pop-up again.
  useEffect(() => {
    if (requestedConnection) navigate('.', { replace: true, state: null })
  }, [navigate, requestedConnection])

  const markGmailReconnect = useCallback(
    (id) => setGmailConnections((current) => markReconnect(current, id)),
    [],
  )
  const markCalendarReconnect = useCallback(
    (id) => setCalendarConnections((current) => markReconnect(current, id)),
    [],
  )

  // Connect email or calendar
  async function connectProvider(provider) {
    if (connectBusy) return
    setNotice(null)
    const source = provider === 'gmail' ? gmailConnections : calendarConnections
    const before = new Map(
      source.map((connection) => [connection.id, connectionStamp(connection)]),
    )
    const url =
      provider === 'gmail' ? getGmailAuthorizationUrl() : getCalendarAuthorizationUrl()
    setGoogleWindowClosed(false)
    const flow = launchOAuthPopup({
      url,
      provider,
      onWindowClosed: () => {
        if (mounted.current) setGoogleWindowClosed(true)
      },
      verifyCompletion: async () => {
        const connections =
          provider === 'gmail'
            ? await listGmailConnections()
            : await listCalendarConnections()
        const changed = hasConnectionChanged(before, connections)
        return Boolean(changed?.status === 'connected')
      },
    })
    if (!flow.opened) {
      if (flow.reason === 'busy') {
        setNotice({
          provider,
          text: 'Another Google window is already open. Finish or close it first.',
        })
        return
      }
      const message =
        'The authorization window was blocked. Allow pop-ups for ParentsOS and try again.'
      setNotice({ provider, text: message, canRetry: true })
      return
    }
    oauthPopup.current = flow
    setConnectBusy(provider)
    try {
      const outcome = await flow.result
      if (!mounted.current) return
      if (outcome.status === 'cancelled') {
        const code =
          provider === 'gmail'
            ? 'GMAIL_AUTHORIZATION_CANCELLED'
            : 'CALENDAR_AUTHORIZATION_CANCELLED'
        const message = getOAuthCallbackFailureMessage(provider, { code })
        setNotice({ provider, text: message, canRetry: true })
        // Google may have finished just before Cancel was pressed, so show the real status.
        refreshConnections().catch(() => {})
        return
      }

      const latest = await refreshConnections()
      const latestConnections = provider === 'gmail' ? latest.gmail : latest.calendar
      const changed = hasConnectionChanged(before, latestConnections)
      const connectedUpdate = changed?.status === 'connected' ? changed : undefined
      if (outcome.status === 'success' || connectedUpdate) {
        const connected =
          connectedUpdate || latestConnections.find((item) => item.status === 'connected')
        if (connected) {
          setNotice(null)
          setJustConnected({
            provider,
            id: connected.id,
            stamp: connectionStamp(connected),
          })
          updateToast(
            'parentsos-oauth-complete',
            'success',
            'Google Account Connected',
            `${connected.email} is connected. Next, choose what ParentsOS can use.`,
          )
        } else {
          setNotice({
            provider,
            text: 'Google finished, but we couldn’t see the new account. Refresh the page to check.',
          })
          showWarning(
            'Authorization completed',
            'Refresh Connected Accounts to review the latest status.',
          )
        }
      } else if (outcome.status === 'failure') {
        const message = getOAuthCallbackFailureMessage(provider, { code: outcome.code })
        setNotice({ provider, text: message, canRetry: true })
        // Cancelling is a choice, not a problem, so the note on the page is enough.
        if (!outcome.code?.endsWith('_AUTHORIZATION_CANCELLED'))
          showError('Authorization could not be completed', message)
      } else {
        const popupClosed = outcome.status === 'closed'
        const message = getOAuthPopupClosedMessage(
          provider,
          popupClosed,
          'connect',
          outcome.status === 'timeout',
        )
        setNotice({ provider, text: message, canRetry: true })
        if (!popupClosed) showWarning('Authorization not completed', message)
      }
    } catch (error) {
      if (mounted.current) {
        const message = describeConnectionError(
          error,
          provider === 'gmail' ? 'Gmail' : 'Calendar',
        )
        setNotice({ provider, text: message, canRetry: true })
        showError('Authorization could not be completed', message)
      }
    } finally {
      if (oauthPopup.current === flow) oauthPopup.current = null
      if (mounted.current) setConnectBusy('')
    }
  }

  // Disconnect account
  async function disconnectConfirmed() {
    if (!confirmation) return
    const { provider, connection } = confirmation
    setBusyAction(true)
    const toastId = showLoading(
      'Disconnecting account…',
      'Removing the saved connection.',
    )
    try {
      if (provider === 'gmail') await disconnectGmail(connection.id)
      else await disconnectCalendar(connection.id)
      updateToast(
        toastId,
        'success',
        `${provider === 'gmail' ? 'Gmail' : 'Calendar'} Disconnected`,
        'The saved connection was removed.',
      )
      await refreshConnections()
    } catch (error) {
      const message = describeConnectionError(
        error,
        provider === 'gmail' ? 'Gmail' : 'Calendar',
      )
      updateToast(toastId, 'error', 'Account Could Not Be Disconnected', message)
      setPageError(message)
    } finally {
      setBusyAction(false)
      setConfirmation(null)
    }
  }

  const details = connectionDetails[connectRequest.provider]

  return (
    <div className="parent-subpage">
      <div className="parent-page-heading">
        <div>
          <h1>Connected accounts</h1>
          <p>Tracking messages on multiple apps and accounts? Connect them here.</p>
        </div>
      </div>
      {pageError && (
        <p className="parent-form-message is-error" role="alert">
          {pageError}{' '}
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setLoading(true)
              setPageError('')
              refreshConnections().catch(() => {})
            }}
          >
            Retry
          </button>
        </p>
      )}
      {/* Accounts list */}
      <section className="connected-integrations" aria-label="Accounts you can connect">
        {providers.map(({ id, name, icon: Icon, another }) => {
          const connections = id === 'gmail' ? gmailConnections : calendarConnections
          const status = getCardStatus({ connections, loading, loadFailed })
          const openConnect = () => setConnectRequest({ open: true, provider: id })
          const isBusy = loading || Boolean(connectBusy)
          const waiting = connectBusy === id && (
            <GoogleWaiting
              windowClosed={googleWindowClosed}
              onShow={() => oauthPopup.current?.focus()}
              onCancel={() => oauthPopup.current?.cancel()}
            />
          )
          const message = !waiting && notice?.provider === id && (
            <ConnectNotice
              notice={notice}
              busy={Boolean(connectBusy)}
              onRetry={() => connectProvider(id)}
              onDismiss={() => setNotice(null)}
            />
          )
          return (
            <article className="parent-panel integration-card" key={id}>
              <header className="integration-card-header">
                <span
                  className={`account-provider-icon ${id === 'gmail' ? 'gmail-provider' : 'calendar-provider'}`}
                >
                  <Icon size={23} aria-hidden="true" />
                </span>
                <div className="integration-card-title">
                  <h2>{name}</h2>
                  <span className={`account-status ${status.tone}`} role="status">
                    <i />
                    {status.text}
                  </span>
                </div>
              </header>

              {/* Not connected */}
              {!connections.length && !loading && !loadFailed && (
                <ConnectStart
                  provider={id}
                  waiting={waiting}
                  notice={message}
                  disabled={isBusy}
                  onConnect={openConnect}
                />
              )}

              {/* Connected accounts */}
              {connections.map((connection) => {
                const needsReconnect = connection.status === 'reconnect_required'
                const isNew =
                  justConnected?.provider === id && justConnected.id === connection.id
                const setupKey = isNew ? justConnected.stamp : 'setup'
                return (
                  <section
                    className="acct-connection"
                    key={connection.id}
                    aria-label={`${name} account ${connection.email}`}
                  >
                    <div className="acct-identity">
                      <div>
                        <b>{connection.email}</b>
                        {connections.length > 1 && (
                          <span
                            className={`account-status ${needsReconnect ? 'is-problem' : 'connected'}`}
                          >
                            <i />
                            {needsReconnect ? 'Needs reconnecting' : 'Connected'}
                          </span>
                        )}
                      </div>
                      <button
                        className="account-action is-danger"
                        type="button"
                        aria-label={`Disconnect ${name} account ${connection.email}`}
                        disabled={busyAction}
                        onClick={() => setConfirmation({ provider: id, connection })}
                      >
                        <Unplug size={15} aria-hidden="true" /> Disconnect
                      </button>
                    </div>
                    {needsReconnect && (
                      <ReconnectPanel
                        provider={id}
                        connection={connection}
                        disabled={isBusy}
                        onReconnect={openConnect}
                      />
                    )}
                    {!needsReconnect && id === 'gmail' && (
                      <GmailSetup
                        key={setupKey}
                        connection={connection}
                        autoOpen={isNew}
                        checkingLimit={checkingLimit}
                        onReconnectRequired={markGmailReconnect}
                      />
                    )}
                    {!needsReconnect && id === 'calendar' && (
                      <CalendarSetup
                        key={setupKey}
                        connection={connection}
                        autoOpen={isNew && !connection.selectedCalendarIds?.length}
                        colorStart={getColorStart(connections, connection.id)}
                        onReconnectRequired={markCalendarReconnect}
                        onUseAnother={openConnect}
                        onSelectionSaved={(selectedCalendarIds) =>
                          setCalendarConnections((current) =>
                            current.map((item) =>
                              item.id === connection.id
                                ? { ...item, selectedCalendarIds }
                                : item,
                            ),
                          )
                        }
                      />
                    )}
                  </section>
                )
              })}

              {/* One more account */}
              {connections.length > 0 && (waiting || message)}
              {connections.length > 0 && !waiting && (
                <button
                  type="button"
                  className="text-button acct-another"
                  disabled={isBusy}
                  onClick={openConnect}
                >
                  <Plus size={16} aria-hidden="true" /> {another}
                </button>
              )}
            </article>
          )
        })}
      </section>
      <p className="integration-privacy-link">
        <LegalPolicyTrigger policyType="privacy" onOpen={openLegalPolicy}>
          Read our Privacy Policy
        </LegalPolicyTrigger>
      </p>
      <ConfirmDialog
        className="parent-glass-dialog connect-details-dialog"
        open={connectRequest.open && !loading}
        onOpenChange={(open) => {
          if (!open) setConnectRequest((current) => ({ ...current, open: false }))
        }}
        icon={ShieldCheck}
        eyebrow="Your permission"
        title={details?.title || ''}
        description={details?.description || ''}
        confirmText={
          <>
            Continue to Google <ArrowRight size={16} aria-hidden="true" />
          </>
        }
        cancelText="Not now"
        footnote="You’ll review and approve Google’s permissions next."
        onConfirm={() => {
          void connectProvider(connectRequest.provider)
        }}
      >
        <ConnectDetails details={details} />
      </ConfirmDialog>
      <ConfirmDialog
        className="parent-glass-dialog"
        open={Boolean(confirmation)}
        onOpenChange={(open) => {
          if (!open && !busyAction) setConfirmation(null)
        }}
        eyebrow="Disconnect account"
        title={`Disconnect ${confirmation?.connection?.email || 'this account'}?`}
        description="ParentsOS will remove its saved connection. Any future access requires authorization again."
        confirmText={busyAction ? 'Disconnecting…' : 'Disconnect'}
        cancelText="Keep connected"
        variant="destructive"
        onConfirm={disconnectConfirmed}
        isLoading={busyAction}
      />
    </div>
  )
}
