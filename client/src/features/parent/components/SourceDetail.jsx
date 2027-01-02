// One source
import { useEffect, useRef, useState } from 'react'
import { Download, Paperclip, ShieldCheck } from 'lucide-react'
import {
  downloadSourceAttachment,
  getSource,
  getSourceContent,
  setSourceContentApproval,
} from '../services/sourceService'
import {
  formatFileSize,
  formatSourceDate,
  getDownloadErrorMessage,
  getEmailAttachmentNote,
  getSourceErrorMessage,
} from '../services/sourcePresentation'
import { showError } from '../../../components/ui/notifications/toastService'

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

// Attachments
function AttachmentList({ sourceId, attachments }) {
  const [downloading, setDownloading] = useState('')

  async function download({ id, name }) {
    if (downloading) return
    setDownloading(id)
    try {
      saveBlob(await downloadSourceAttachment(sourceId, id), name)
    } catch (error) {
      showError('File Could Not Be Downloaded', getDownloadErrorMessage(error))
    } finally {
      setDownloading('')
    }
  }

  return (
    <ul className="source-file-list" aria-label="Files">
      {attachments.map((file) => (
        <li key={file.id}>
          <Paperclip size={14} aria-hidden="true" />
          <span>{file.name}</span>
          <small>{file.note || formatFileSize(file.size)}</small>
          {!file.note && (
            <button
              type="button"
              className="account-action"
              disabled={Boolean(downloading)}
              aria-label={`Download ${file.name}`}
              onClick={() => download(file)}
            >
              <Download size={13} aria-hidden="true" />{' '}
              {downloading === file.id ? 'Preparing…' : 'Download'}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

// Email details
function GmailSourceDetail({ source, onApprovalChange }) {
  const [approved, setApproved] = useState(source.contentApproved)
  const [content, setContent] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const request = useRef(null)

  useEffect(() => () => request.current?.abort(), [])

  async function openEmail() {
    if (busy) return
    setBusy('open')
    setError('')
    const controller = new AbortController()
    request.current = controller
    try {
      if (!approved) {
        await setSourceContentApproval(source.id, true)
        if (controller.signal.aborted) return
        setApproved(true)
        onApprovalChange(source.id, true)
      }
      const result = await getSourceContent(source.id, { signal: controller.signal })
      if (!controller.signal.aborted) setContent(result)
    } catch (requestError) {
      if (!controller.signal.aborted) setError(getSourceErrorMessage(requestError))
    } finally {
      if (!controller.signal.aborted) setBusy('')
    }
  }

  async function withdraw() {
    if (busy) return
    setBusy('withdraw')
    setError('')
    try {
      await setSourceContentApproval(source.id, false)
      setApproved(false)
      setContent(null)
      onApprovalChange(source.id, false)
    } catch (requestError) {
      setError(getSourceErrorMessage(requestError))
    } finally {
      setBusy('')
    }
  }

  const display = content?.display
  return (
    <>
      {!approved && (
        <p className="source-approval-note">
          <ShieldCheck size={16} aria-hidden="true" /> ParentsOS hasn’t opened this email.
          If you approve, we’ll get it from Gmail and show it here. We don’t save the
          message.
        </p>
      )}
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      {content && (
        <article className="source-email">
          <h3>{display?.subject || 'No subject'}</h3>
          <p className="source-email-meta">
            From{' '}
            {display?.senderName
              ? `${display.senderName} (${display.senderEmail})`
              : display?.senderEmail}{' '}
            · {formatSourceDate(display?.sentAt || display?.receivedAt)}
          </p>
          <pre className="source-text">
            {content.text ||
              'This email has no text we can show. Open it in Gmail to read it.'}
          </pre>
          {content.attachments.length > 0 && (
            <AttachmentList
              sourceId={source.id}
              attachments={content.attachments.map((file) => ({
                id: file.id,
                name: file.displayName,
                size: file.sizeBytes,
                note: getEmailAttachmentNote(file.status),
              }))}
            />
          )}
        </article>
      )}
      <div className="source-detail-actions">
        {!content && (
          <button
            className="button small-parent-button"
            type="button"
            disabled={Boolean(busy)}
            onClick={openEmail}
          >
            {busy === 'open' ? 'Opening…' : approved ? 'Open email' : 'Approve and open'}
          </button>
        )}
        {approved && (
          <button
            className="account-action"
            type="button"
            disabled={Boolean(busy)}
            onClick={withdraw}
          >
            {busy === 'withdraw' ? 'Removing…' : 'Remove approval'}
          </button>
        )}
      </div>
    </>
  )
}

// File or note details
export function SourceDetail({ sourceId, onApprovalChange }) {
  const [state, setState] = useState({ source: null, error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    getSource(sourceId)
      .then((source) => {
        if (active) setState({ source, error: '' })
      })
      .catch((error) => {
        if (active) setState({ source: null, error: getSourceErrorMessage(error) })
      })
    return () => {
      active = false
    }
  }, [attempt, sourceId])

  const { source, error } = state
  if (error)
    return (
      <p className="parent-form-message is-error" role="alert">
        {error}{' '}
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setState({ source: null, error: '' })
            setAttempt((value) => value + 1)
          }}
        >
          Retry
        </button>
      </p>
    )
  if (!source)
    return (
      <p className="integration-loading" role="status">Loading…</p>
    )
  if (source.kind === 'gmail_email')
    return <GmailSourceDetail source={source} onApprovalChange={onApprovalChange} />
  return (
    <>
      {source.text && <pre className="source-text">{source.text}</pre>}
      {source.attachments?.length > 0 && (
        <AttachmentList
          sourceId={source.id}
          attachments={source.attachments.map((file) => ({
            id: file.id,
            name: file.originalFilename,
            size: file.sizeBytes,
          }))}
        />
      )}
    </>
  )
}
