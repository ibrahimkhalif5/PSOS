// Bell and its notifications
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, CalendarDays, CalendarX2, Unplug, UserCheck, UserX } from 'lucide-react'
import {
  getReadIds,
  loadNotifications,
  saveReadIds,
} from '../../features/parent/services/parentNotifications'
import './NotificationBell.css'

const CHECK_EVERY = 10 * 60 * 1000

const icons = {
  clash: CalendarX2,
  reconnect: Unplug,
  event: CalendarDays,
  joined: UserCheck,
  expired: UserX,
}

// Most important first
function getItems(data) {
  return data ? [...data.needsYou, ...data.news, ...data.comingUp] : []
}

// Only these count as new
function getCountedIds(data) {
  return data ? [...data.needsYou, ...data.news].map((item) => item.id) : []
}

// One notification
function NotificationRow({ item, isNew, onOpen }) {
  const Icon = icons[item.kind]
  return (
    <li>
      <Link
        className={`notification-row is-${item.kind} ${isNew ? 'is-new' : ''}`}
        to={item.to}
        state={item.state}
        onClick={() => onOpen(item)}
      >
        <span className="notification-icon">
          <Icon size={20} aria-hidden="true" />
        </span>
        <span className="notification-text">
          {isNew && <span className="visually-hidden">New: </span>}
          <span>
            {item.text.map((part, index) =>
              index % 2 === 0 ? <b key={index}>{part}</b> : part,
            )}
          </span>
          <small>{item.detail}</small>
        </span>
      </Link>
    </li>
  )
}

// Grey shapes while loading
function LoadingRows() {
  return (
    <div role="status">
      <span className="visually-hidden">Loading notifications</span>
      {[1, 2, 3].map((row) => (
        <div className="notification-row is-loading" key={row} aria-hidden="true">
          <span className="notification-icon" />
          <span className="notification-text">
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  )
}

// What the panel shows
export function NotificationPanel({ data, newIds, onOpen, onReadAll, onRetry }) {
  const items = getItems(data)
  return (
    <>
      <header>
        <h2>Notifications</h2>
        {newIds.length > 0 && (
          <button type="button" onClick={onReadAll}>
            Mark all as read
          </button>
        )}
      </header>

      {!data && <LoadingRows />}

      {items.length > 0 && (
        <ul>
          {items.map((item) => (
            <NotificationRow
              key={item.id}
              item={item}
              isNew={newIds.includes(item.id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}

      {/* Something did not load */}
      {data?.incomplete && (
        <div className="notification-note" role="status">
          Some updates could not load.
          <button type="button" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {/* Nothing to show */}
      {data && !data.incomplete && items.length === 0 && (
        <p className="notification-note">No new notifications</p>
      )}
    </>
  )
}

export function NotificationBell({ onOpen }) {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [readIds, setReadIds] = useState([])
  const wrap = useRef(null)
  const button = useRef(null)
  const mounted = useRef(false)

  // Get the latest
  const refresh = useCallback(async () => {
    const next = await loadNotifications()
    if (!mounted.current) return
    const ids = getCountedIds(next)
    const saved = getReadIds(next.accountId, ids)
    setData(next)
    setReadIds((current) => [
      ...new Set([...saved, ...current.filter((id) => ids.includes(id))]),
    ])
    // Forget old ones once everything has loaded
    if (!next.incomplete) saveReadIds(next.accountId, saved)
  }, [])

  // Check now, then every 10 minutes
  useEffect(() => {
    mounted.current = true
    refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) refresh()
    }, CHECK_EVERY)
    return () => {
      mounted.current = false
      window.clearInterval(timer)
    }
  }, [refresh])

  // Close with Escape or a click outside
  useEffect(() => {
    if (!open) return undefined
    function closeOnEscape(event) {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    function closeOutside(event) {
      if (!wrap.current?.contains(event.target)) setOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    document.addEventListener('pointerdown', closeOutside)
    return () => {
      window.removeEventListener('keydown', closeOnEscape)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [open])

  const newIds = getCountedIds(data).filter((id) => !readIds.includes(id))

  function toggle() {
    if (!open) {
      onOpen?.()
      refresh()
    }
    setOpen(!open)
  }

  // Mark as read
  function markRead(ids) {
    const next = [...new Set([...readIds, ...ids])]
    setReadIds(next)
    saveReadIds(data.accountId, next)
  }

  return (
    <div
      className="parent-popover-wrap notification-wrap"
      ref={wrap}
      onBlur={(event) => {
        // Close when the keyboard moves past the panel
        const next = event.relatedTarget
        if (next && !wrap.current?.contains(next)) setOpen(false)
      }}
    >
      <button
        ref={button}
        className={`parent-notification-button ${open ? 'is-active' : ''}`}
        type="button"
        aria-label={
          newIds.length ? `Notifications, ${newIds.length} new` : 'Notifications'
        }
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
      >
        <Bell size={19} aria-hidden="true" />
        {newIds.length > 0 && (
          <span className="notification-count" aria-hidden="true">
            {newIds.length > 9 ? '9+' : newIds.length}
          </span>
        )}
      </button>
      {open && (
        <div
          id={panelId}
          className="parent-popover notification-panel"
          role="region"
          aria-label="Notifications"
        >
          <NotificationPanel
            data={data}
            newIds={newIds}
            onOpen={(item) => {
              markRead([item.id])
              setOpen(false)
            }}
            onReadAll={() => {
              markRead(newIds)
              button.current?.focus()
            }}
            onRetry={refresh}
          />
        </div>
      )}
    </div>
  )
}
