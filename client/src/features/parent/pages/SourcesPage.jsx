// Sources: emails, files and notes
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Files,
  Inbox,
  Mail,
  StickyNote,
} from 'lucide-react'
import { AddSourcePanel } from '../components/AddSourcePanel'
import { SourceDetail } from '../components/SourceDetail'
import { listSources } from '../services/sourceService'
import {
  formatSourceDate,
  getSourceErrorMessage,
  getSourceKindLabel,
  getSourceTitle,
} from '../services/sourcePresentation'
import './SourcesPage.css'

const kindIcons = {
  note: StickyNote,
  typed_document: FileText,
  file: Files,
  gmail_email: Mail,
}
const kindTones = { note: 'yellow', file: 'olive', gmail_email: 'terracotta' }
const blockedCodes = new Set(['HOUSEHOLD_NOT_FOUND', 'HOUSEHOLD_OWNER_REQUIRED'])

export default function SourcesPage() {
  const [sources, setSources] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  const [openId, setOpenId] = useState('')
  const mounted = useRef(false)

  const loadFirstPage = useCallback(
    () =>
      listSources()
        .then((page) => {
          if (!mounted.current) return
          setSources(page.sources)
          setNextCursor(page.nextCursor)
          setError(null)
        })
        .catch((requestError) => {
          if (mounted.current) setError(requestError)
        })
        .finally(() => {
          if (mounted.current) setLoading(false)
        }),
    [],
  )

  useEffect(() => {
    mounted.current = true
    void loadFirstPage()
    return () => {
      mounted.current = false
    }
  }, [loadFirstPage])

  // Load more
  async function loadMore() {
    if (loadingMore || !nextCursor) return
    setLoadingMore(true)
    try {
      const page = await listSources({ cursor: nextCursor })
      if (!mounted.current) return
      setSources((current) => {
        const known = new Set(current.map(({ id }) => id))
        return [...current, ...page.sources.filter(({ id }) => !known.has(id))]
      })
      setNextCursor(page.nextCursor)
      setError(null)
    } catch (requestError) {
      if (mounted.current) setError(requestError)
    } finally {
      if (mounted.current) setLoadingMore(false)
    }
  }

  // Update approval
  function updateApproval(id, contentApproved) {
    setSources((current) =>
      current.map((source) =>
        source.id === id ? { ...source, contentApproved } : source,
      ),
    )
  }

  const blocked = blockedCodes.has(error?.code)
  return (
    <div className="parent-subpage sources-page">
      <div className="parent-page-heading">
        <div>
          <h1>Sources</h1>
          <p>Keep school emails, forms and notes together in one place.</p>
        </div>
      </div>
      {blocked ? (
        <section className="parent-panel sources-empty">
          <span className="empty-icon">
            <Inbox size={26} aria-hidden="true" />
          </span>
          <h2>
            {error.code === 'HOUSEHOLD_NOT_FOUND'
              ? 'Set up your household first'
              : 'Only the household owner can use Sources'}
          </h2>
          <p>{getSourceErrorMessage(error)}</p>
          <Link className="account-action" to="/parent/family">Open My Family</Link>
        </section>
      ) : (
        <div className="sources-layout">
          <AddSourcePanel
            onAdded={() => {
              void loadFirstPage()
            }}
          />
          {/* Your sources */}
          <section
            className="parent-panel sources-list-panel"
            aria-labelledby="sources-list-title"
          >
            <header>
              <h2 id="sources-list-title">Your sources</h2>
              <Link to="/parent/accounts">Choose Gmail senders</Link>
            </header>
            {error && (
              <p className="parent-form-message is-error" role="alert">
                {getSourceErrorMessage(error)}{' '}
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setLoading(true)
                    void loadFirstPage()
                  }}
                >
                  Retry
                </button>
              </p>
            )}
            {loading && (
              <p className="integration-loading" role="status">Loading your sources…</p>
            )}
            {!loading && !error && sources.length === 0 && (
              <div className="sources-empty">
                <span className="empty-icon">
                  <Inbox size={26} aria-hidden="true" />
                </span>
                <h3>Nothing here yet</h3>
                <p>
                  Upload a form, write a note, or turn on email checking in Connected
                  Accounts.
                </p>
              </div>
            )}
            {sources.length > 0 && (
              <ul className="sources-list">
                {sources.map((source) => {
                  const Icon = kindIcons[source.kind] || FileText
                  const isOpen = openId === source.id
                  return (
                    <li key={source.id}>
                      <button
                        type="button"
                        className="source-row"
                        aria-expanded={isOpen}
                        aria-controls={`source-${source.id}`}
                        onClick={() => setOpenId(isOpen ? '' : source.id)}
                      >
                        <span
                          className={`source-icon is-${kindTones[source.kind] || 'teal'}`}
                        >
                          <Icon size={19} aria-hidden="true" />
                        </span>
                        <span className="source-row-copy">
                          <b>{getSourceTitle(source)}</b>
                          <small>
                            {getSourceKindLabel(source.kind)} ·{' '}
                            {source.kind === 'gmail_email'
                              ? source.contentApproved
                                ? 'Approved'
                                : 'Needs your approval'
                              : `Added ${formatSourceDate(source.createdAt)}`}
                            {source.attachmentCount
                              ? ` · ${source.attachmentCount} ${source.attachmentCount === 1 ? 'file' : 'files'}`
                              : ''}
                          </small>
                        </span>
                        {isOpen ? (
                          <ChevronDown size={16} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={16} aria-hidden="true" />
                        )}
                      </button>
                      {isOpen && (
                        <div className="source-detail" id={`source-${source.id}`}>
                          <SourceDetail
                            sourceId={source.id}
                            onApprovalChange={updateApproval}
                          />
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
            {nextCursor && (
              <button
                className="account-action sources-more"
                type="button"
                disabled={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? 'Loading…' : 'Show more'}
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
