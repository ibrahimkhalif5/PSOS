// Choose people, or the whole inbox
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowRight, Plus, Search, X } from 'lucide-react'
import {
  getGmailMonitoring,
  listGmailLabels,
  saveGmailPreferences,
  searchGmailSenders,
} from '../services/gmailService'
import {
  buildChoices,
  getOtherLabels,
  isWholeInbox,
  startsWholeInbox,
} from '../services/gmailChoices'
import {
  hasAllowedSelection,
  isReconnectRequired,
} from '../services/gmailMonitoringPresentation'
import {
  describeSenderSearch,
  EMAILS_PER_SEARCH,
  filterSenders,
  parseSenderAddress,
  scanSenders,
} from '../services/gmailSenderSearch'
import { haveSameChoices } from '../services/connectionSetup'
import { describeConnectionError } from '../services/connectionErrors'

const MAX_CHOICES = 100
const AUTO_SEARCH_LENGTH = 3
const AUTO_SEARCH_DELAY = 600
const noSenders = { senders: [], nextPageToken: '', checked: 0 }

const modes = [
  {
    id: 'people',
    title: 'Only people I choose',
    text: 'School, coach, daycare. Recommended.',
  },
  {
    id: 'inbox',
    title: 'Everything in my inbox',
    text: 'We look at every new email you receive.',
  },
]

// People or inbox
function ModeChoice({ name, mode, disabled, onChange }) {
  return (
    <fieldset className="acct-modes" disabled={disabled}>
      <legend className="visually-hidden">What should we watch?</legend>
      {modes.map(({ id, title, text }) => (
        <label key={id} className={mode === id ? 'is-chosen' : undefined}>
          <input
            type="radio"
            name={name}
            value={id}
            checked={mode === id}
            onChange={() => onChange(id)}
          />
          <span>
            <b>{title}</b>
            <small>{text}</small>
          </span>
        </label>
      ))}
    </fieldset>
  )
}

// Chosen items
function ChosenItems({
  title,
  items = [],
  getName = (item) => item,
  disabled,
  onRemove,
}) {
  if (!items.length) return null
  return (
    <div className="integration-chosen">
      <small>{title}</small>
      {items.map((item) => (
        <button
          key={item}
          type="button"
          disabled={disabled}
          aria-label={`Remove ${getName(item)}`}
          onClick={() => onRemove(item)}
        >
          {getName(item)}
          <X size={11} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

// The picker
export function GmailPicker({
  connection,
  saved,
  isFinished,
  onSaved,
  onCancel,
  onLater,
  onReconnectRequired,
}) {
  const [mode, setMode] = useState(isWholeInbox(saved) ? 'inbox' : 'people')
  const [leavingOut, setLeavingOut] = useState(false)
  const [picked, setPicked] = useState(saved)
  const [query, setQuery] = useState('')
  const [known, setKnown] = useState(noSenders)
  const [scan, setScan] = useState({ loading: true, error: '', stopped: false })
  const [labels, setLabels] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const sequence = useRef(0)
  const queryRef = useRef('')
  const connectionId = connection.id
  const isInbox = mode === 'inbox'
  // With the whole inbox, the list stays hidden until parents ask for it
  const showList = !isInbox || leavingOut
  const field = isInbox ? 'blockedSenderEmails' : 'senderEmails'
  const ticked = picked[field] || []
  const choices = buildChoices(mode, picked)
  const hasOldLabels =
    getOtherLabels(saved).length > 0 || Boolean(saved.blockedLabelIds?.length)

  const handleFailure = useCallback(
    (failure) => {
      if (isReconnectRequired(failure)) onReconnectRequired(connectionId)
      return describeConnectionError(failure, 'Gmail')
    },
    [connectionId, onReconnectRequired],
  )

  const runScan = useCallback(
    async (from) => {
      const current = ++sequence.current
      const isCurrent = () => sequence.current === current
      try {
        await scanSenders({
          fetchPage: (input) => searchGmailSenders(connectionId, input),
          known: from,
          getQuery: () => queryRef.current,
          onBatch: setKnown,
          isCurrent,
        })
        if (isCurrent()) setScan({ loading: false, error: '', stopped: false })
      } catch (failure) {
        if (!isCurrent()) return
        if (failure.code === 'INVALID_GMAIL_PAGE_TOKEN')
          setKnown((value) => ({ ...value, nextPageToken: '', checked: 0 }))
        setScan({ loading: false, error: handleFailure(failure), stopped: true })
      }
    },
    [connectionId, handleFailure],
  )

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) return runScan(noSenders)
    })
    return () => {
      active = false
      sequence.current += 1
    }
  }, [runScan])

  // Names of labels chosen before
  useEffect(() => {
    if (!hasOldLabels) return undefined
    let active = true
    listGmailLabels(connectionId)
      .then((items) => {
        if (active) setLabels(items)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [connectionId, hasOldLabels])

  const search = query.trim()
  const shownSenders = filterSenders(known.senders, query)
  const typedAddress = parseSenderAddress(query)
  // A rejected page position restarts from the newest email, so checked goes back to 0.
  const hasMore = Boolean(known.nextPageToken) || !known.checked
  const shouldAutoSearch =
    search.length >= AUTO_SEARCH_LENGTH &&
    !shownSenders.length &&
    !typedAddress &&
    !scan.loading &&
    !scan.stopped &&
    hasMore &&
    known.checked < EMAILS_PER_SEARCH

  function searchOlder() {
    if (scan.loading || !hasMore) return
    setScan({ loading: true, error: '', stopped: false })
    void runScan(known)
  }

  // Typing filters what is loaded at once. Older email is read only when nothing loaded matches.
  useEffect(() => {
    if (!shouldAutoSearch) return undefined
    const timer = setTimeout(() => {
      setScan({ loading: true, error: '', stopped: false })
      void runScan(known)
    }, AUTO_SEARCH_DELAY)
    return () => clearTimeout(timer)
  }, [shouldAutoSearch, query, known, runScan])

  function changeQuery(value) {
    queryRef.current = value
    setQuery(value)
    if (scan.stopped && !scan.error)
      setScan((current) => ({ ...current, stopped: false }))
  }

  function stopSearch() {
    sequence.current += 1
    setScan({ loading: false, error: '', stopped: true })
  }

  function changeMode(next) {
    setError('')
    setMode(next)
    setLeavingOut(false)
    changeQuery('')
  }

  // Check or uncheck a person
  function toggle(email) {
    const isTicked = ticked.includes(email)
    if (!isTicked && ticked.length >= MAX_CHOICES) {
      setError(`You can choose up to ${MAX_CHOICES} people.`)
      return
    }
    setError('')
    setPicked({
      ...picked,
      [field]: isTicked ? ticked.filter((entry) => entry !== email) : [...ticked, email],
    })
  }

  function removeLabel(list, id) {
    setPicked({ ...picked, [list]: picked[list].filter((entry) => entry !== id) })
  }

  function addAddress(address) {
    if (!ticked.includes(address)) toggle(address)
    changeQuery('')
  }

  async function save({ later = false } = {}) {
    setSaving(true)
    setError('')
    try {
      // Was checking on just before saving?
      const before = isFinished ? await getGmailMonitoring(connectionId) : null
      // The whole inbox is a bigger permission, so parents agree to it again
      const wasOn = Boolean(before?.enabled) && !startsWholeInbox(before.scope, choices)
      const next = await saveGmailPreferences(connectionId, choices)
      await onSaved(next, { later, wasOn })
    } catch (failure) {
      setError(handleFailure(failure))
      setSaving(false)
    }
  }

  // Keep what was ticked, then stop here
  function finishLater() {
    if (hasAllowedSelection(choices) && !haveSameChoices(saved, choices))
      void save({ later: true })
    else onLater()
  }

  const canAddTyped = typedAddress && !ticked.includes(typedAddress)
  const labelName = (id) => labels.find((label) => label.id === id)?.name || 'Gmail label'
  const hadChoices = hasAllowedSelection(saved)
  const hasChoices = hasAllowedSelection(choices)
  const changed = !haveSameChoices(saved, choices)
  const needsNewYes = isFinished && startsWholeInbox(saved, choices)

  return (
    <div className="connection-step-body">
      <ModeChoice
        name={`watch-${connectionId}`}
        mode={mode}
        disabled={saving}
        onChange={changeMode}
      />
      {isFinished && !isInbox && !isWholeInbox(saved) && (
        <p>Add anyone here and save. We’ll watch for their emails too.</p>
      )}
      {isInbox && (
        <button
          className="text-button acct-leave-out"
          type="button"
          aria-expanded={leavingOut}
          disabled={saving}
          onClick={() => {
            setLeavingOut(!leavingOut)
            changeQuery('')
          }}
        >
          {leavingOut ? 'Hide the list' : 'Leave someone out (optional)'}
        </button>
      )}
      {showList && (
        <>
          <form
            className="integration-search-form"
            onSubmit={(event) => {
              event.preventDefault()
              searchOlder()
            }}
          >
            <label htmlFor={`sender-search-${connectionId}`}>
              Find a person, or type their email address
            </label>
            <div>
              <input
                id={`sender-search-${connectionId}`}
                type="search"
                value={query}
                maxLength={100}
                autoComplete="off"
                onChange={(event) => changeQuery(event.target.value)}
                placeholder="Name or email"
              />
              <button
                className="account-action"
                type="submit"
                disabled={scan.loading || !hasMore}
              >
                <Search size={14} aria-hidden="true" /> Search
              </button>
            </div>
          </form>
          {canAddTyped && (
            <button
              className="account-action connection-add-address"
              type="button"
              disabled={saving}
              onClick={() => addAddress(typedAddress)}
            >
              <Plus size={14} aria-hidden="true" /> {isInbox ? 'Leave out' : 'Add'}{' '}
              {typedAddress}
            </button>
          )}

          {scan.error && (
            <p className="parent-form-message is-error" role="alert">
              {scan.error}
            </p>
          )}
          {!shouldAutoSearch && (shownSenders.length > 0 || !scan.loading) && (
            <p className="integration-empty-detail" role="status">
              {describeSenderSearch({
                search,
                count: shownSenders.length,
                checked: known.checked,
                hasMore,
              })}
              {search &&
                !shownSenders.length &&
                !typedAddress &&
                ' You can type the full email address above and add it.'}
            </p>
          )}
          {shownSenders.length > 0 && (
            <div
              className="integration-choice-list"
              role="group"
              aria-label={isInbox ? 'People to leave out' : 'People to watch'}
            >
              {shownSenders.map((sender) => (
                <label key={sender.email}>
                  <input
                    type="checkbox"
                    checked={ticked.includes(sender.email)}
                    disabled={saving}
                    onChange={() => toggle(sender.email)}
                  />
                  <span>
                    <b>{sender.name}</b>
                    {sender.name !== sender.email && <small>{sender.email}</small>}
                  </span>
                </label>
              ))}
            </div>
          )}
          {scan.loading && (
            <p className="integration-loading" role="status">
              {known.checked
                ? `Looking through older emails${search ? ` for “${search}”` : ''}… About ${known.checked} checked. `
                : 'Finding recent senders…'}
              {known.checked > 0 && (
                <button type="button" className="text-button" onClick={stopSearch}>
                  Stop
                </button>
              )}
            </p>
          )}
          {!scan.loading && hasMore && (
            <button
              className="account-action integration-load-more"
              type="button"
              onClick={searchOlder}
            >
              Look through older emails
            </button>
          )}
        </>
      )}

      <div className="connection-choices" aria-live="polite">
        <ChosenItems
          title={isInbox ? 'Left out' : 'People you chose'}
          items={ticked}
          disabled={saving}
          onRemove={toggle}
        />
        <ChosenItems
          title="Labels you chose before"
          items={getOtherLabels(picked)}
          getName={labelName}
          disabled={saving}
          onRemove={(id) => removeLabel('labelIds', id)}
        />
        <ChosenItems
          title="Labels left out before"
          items={picked.blockedLabelIds}
          getName={labelName}
          disabled={saving}
          onRemove={(id) => removeLabel('blockedLabelIds', id)}
        />
        {!hasChoices && (
          <p className="integration-empty-detail">
            {hadChoices
              ? 'With nothing chosen, email checking turns off.'
              : 'Choose at least one person to continue.'}
          </p>
        )}
      </div>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      <div className="connection-step-actions">
        <button
          className="button small-parent-button"
          type="button"
          disabled={saving || (!hasChoices && !hadChoices)}
          onClick={changed ? () => save() : onCancel}
        >
          {saving ? (
            'Saving…'
          ) : isFinished && !needsNewYes ? (
            'Save changes'
          ) : hasChoices || !hadChoices ? (
            <>
              Save and continue <ArrowRight size={15} aria-hidden="true" />
            </>
          ) : (
            'Save'
          )}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={saving}
          onClick={hadChoices ? onCancel : finishLater}
        >
          {hadChoices ? 'Cancel' : 'Finish later'}
        </button>
      </div>
    </div>
  )
}
