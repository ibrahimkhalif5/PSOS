// Chosen emails
import { useEffect, useState } from 'react'
import { Inbox, MailX, Settings2, Tag } from 'lucide-react'
import { ConfirmDialog } from '../../../components/ui/confirm-dialog/ConfirmDialog'
import { describeConnectionError } from '../services/connectionErrors'
import { countChoices } from '../services/connectionSetup'
import { getOtherLabels, INBOX, isWholeInbox } from '../services/gmailChoices'
import { listGmailLabels } from '../services/gmailService'

const SHOWN_AT_FIRST = 5

// Words in the "turn off" pop-up
function describeStopping({ kind, id }) {
  const label = id === INBOX ? 'your inbox' : 'this label'
  const source = kind === 'labelIds' ? label : 'this email'
  return `When you turn this off, you’ll no longer receive notifications from ${source}.`
}

// Picture beside each row
function RowIcon({ item }) {
  if (item.id === INBOX) return <Inbox size={17} />
  if (item.kind === 'labelIds') return <Tag size={15} />
  return item.name[0].toUpperCase()
}

// Chosen or blocked list
function ChosenRows({ items, onStop, canStop = () => true, isBlocked = false }) {
  const [showAll, setShowAll] = useState(false)
  const shown = showAll ? items : items.slice(0, SHOWN_AT_FIRST)
  return (
    <>
      <ul className="acct-rows">
        {shown.map((item) => (
          <li className="acct-row" key={`${item.kind}:${item.id}`}>
            <span
              className={`acct-avatar${isBlocked ? ' is-off' : ''}`}
              aria-hidden="true"
            >
              <RowIcon item={item} />
            </span>
            <div className="acct-row-text">
              <span>{item.name}</span>
              {item.detail && <small>{item.detail}</small>}
            </div>
            {onStop && canStop(item) && (
              <button
                className="text-button"
                type="button"
                aria-label={`Turn off ${item.name}`}
                onClick={() => onStop(item)}
              >
                Turn off
              </button>
            )}
          </li>
        ))}
      </ul>
      {items.length > SHOWN_AT_FIRST && (
        <button
          className="text-button acct-show-all"
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll(!showAll)}
        >
          {showAll ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </>
  )
}

// All chosen emails
export function GmailChosenSummary({
  connectionId,
  preferences,
  isOn,
  headingRef,
  onChange,
  onStopWatching,
}) {
  const {
    senderEmails = [],
    blockedSenderEmails = [],
    blockedLabelIds = [],
  } = preferences
  const [labelNames, setLabelNames] = useState({})
  const [stopping, setStopping] = useState({ open: false, item: null })
  const [error, setError] = useState('')
  const needsLabelNames = getOtherLabels(preferences).length + blockedLabelIds.length > 0
  const isInbox = isWholeInbox(preferences)

  useEffect(() => {
    if (!needsLabelNames) return undefined
    let active = true
    // Names are a nicety here, so a failed lookup keeps the plain wording below.
    listGmailLabels(connectionId)
      .then((labels) => {
        if (active)
          setLabelNames(Object.fromEntries(labels.map((label) => [label.id, label.name])))
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [connectionId, needsLabelNames])

  const senders = (emails) =>
    emails.map((email) => ({ kind: 'senderEmails', id: email, name: email }))
  const labels = (ids) =>
    ids.map((id) => ({
      kind: 'labelIds',
      id,
      name: labelNames[id] || 'Gmail label',
      detail: 'Label',
    }))
  const inbox = {
    kind: 'labelIds',
    id: INBOX,
    name: 'Everything in your inbox',
    detail: 'Every new email you receive',
  }
  // With one choice left, turning it off is the same as turning off checking, which has its own switch.
  const onStop =
    isOn && onStopWatching && countChoices(preferences) > 1
      ? (item) => {
          setError('')
          setStopping({ open: true, item })
        }
      : undefined
  const { item } = stopping

  const chosen = [
    ...(isInbox ? [inbox] : []),
    ...senders(senderEmails),
    ...labels(getOtherLabels(preferences)),
  ]
  const blocked = [...senders(blockedSenderEmails), ...labels(blockedLabelIds)]

  const title = isInbox ? 'What we watch' : 'Who you chose'

  return (
    <section aria-label={title}>
      <header className="acct-panel-head">
        <h3 ref={headingRef} tabIndex={-1}>
          {title}
        </h3>
        <button className="account-action" type="button" onClick={onChange}>
          <Settings2 size={15} aria-hidden="true" /> Change
        </button>
      </header>
      <ChosenRows
        items={chosen}
        onStop={onStop}
        // With the whole inbox on, turning off one person would change nothing
        canStop={(row) => !isInbox || row.id === INBOX}
      />
      {blocked.length > 0 && (
        <>
          <h4>Left out</h4>
          <ChosenRows items={blocked} isBlocked />
        </>
      )}
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog
        className="parent-glass-dialog"
        open={stopping.open}
        onOpenChange={(open) => {
          if (!open) setStopping((current) => ({ ...current, open: false }))
        }}
        icon={MailX}
        eyebrow="Email checking"
        title={`Turn off ${item?.id === INBOX ? 'your whole inbox' : item?.name || 'this sender'}?`}
        description={item ? describeStopping(item) : ''}
        confirmText="Turn off"
        cancelText="Keep it on"
        onConfirm={() => onStopWatching(item)}
        onError={(failure) => setError(describeConnectionError(failure, 'Gmail'))}
      />
    </section>
  )
}
