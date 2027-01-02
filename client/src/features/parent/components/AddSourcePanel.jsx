// Add a file or note
import { useRef, useState } from 'react'
import { FileText, StickyNote, UploadCloud, X } from 'lucide-react'
import { createTextSource, uploadSourceFiles } from '../services/sourceService'
import {
  canTypeInstead,
  countCharacters,
  formatFileSize,
  getFileSelectionError,
  getFileSourceErrors,
  getSourceErrorMessage,
  getTextSourceErrors,
  maxSourceFiles,
  sourceFileAccept,
  sourceTextLimits,
  sourceTitleLimit,
} from '../services/sourcePresentation'
import {
  showLoading,
  updateToast,
} from '../../../components/ui/notifications/toastService'

const modes = [
  ['file', 'Upload files', UploadCloud],
  ['note', 'Write a note', StickyNote],
  ['typed_document', 'Paste a document', FileText],
]

export function AddSourcePanel({ onAdded }) {
  const [mode, setMode] = useState('file')
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [files, setFiles] = useState([])
  const [approved, setApproved] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const [requestError, setRequestError] = useState(null)
  const fileInput = useRef(null)
  const isFile = mode === 'file'

  function changeMode(nextMode) {
    setMode(nextMode)
    setErrors({})
    setRequestError(null)
    setApproved(false)
  }

  function addFiles(selected) {
    const known = new Set(files.map((file) => `${file.name}:${file.size}`))
    const next = [
      ...files,
      ...[...selected].filter((file) => !known.has(`${file.name}:${file.size}`)),
    ]
    const selectionError = getFileSelectionError(next)
    setRequestError(null)
    setErrors((current) => ({ ...current, files: selectionError }))
    if (!selectionError) setFiles(next)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const nextErrors = isFile
      ? getFileSourceErrors({ title, files, approved })
      : getTextSourceErrors({ kind: mode, title, text, approved })
    setErrors(nextErrors)
    setRequestError(null)
    if (Object.keys(nextErrors).length) return

    setBusy(true)
    const toastId = showLoading(
      isFile ? 'Uploading…' : 'Saving…',
      isFile ? 'Checking your files are safe to store.' : 'Adding this to your sources.',
    )
    try {
      const source = isFile
        ? await uploadSourceFiles({ title, files })
        : await createTextSource({ kind: mode, title, text })
      updateToast(toastId, 'success', 'Source Added', 'It’s now in your sources.')
      setTitle('')
      setText('')
      setFiles([])
      setApproved(false)
      onAdded(source)
    } catch (error) {
      setRequestError(error)
      updateToast(toastId, 'error', 'Source Not Added', getSourceErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="parent-panel add-source-panel" aria-labelledby="add-source-title">
      <h2 id="add-source-title">Add a source</h2>
      <div className="source-modes" role="group" aria-label="How do you want to add it?">
        {modes.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            disabled={busy}
            onClick={() => changeMode(id)}
          >
            <Icon size={16} aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      <form onSubmit={submit} noValidate aria-busy={busy}>
        <label className="source-field" htmlFor="source-title">
          Title (optional)
          <input
            id="source-title"
            value={title}
            maxLength={sourceTitleLimit * 2}
            disabled={busy}
            placeholder="e.g. Field trip form"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'source-title-error' : undefined}
            onChange={(event) => setTitle(event.target.value)}
          />
          {errors.title && (
            <small className="parent-field-error" id="source-title-error">
              {errors.title}
            </small>
          )}
        </label>

        {isFile ? (
          <div className="source-field">
            <div
              className={`source-dropzone ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => {
                event.preventDefault()
                if (!busy) setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                if (!busy) addFiles(event.dataTransfer.files)
              }}
            >
              <UploadCloud size={26} aria-hidden="true" />
              <p>
                <b>Drag and drop your files here</b>
              </p>
              <button
                className="account-action"
                type="button"
                disabled={busy || files.length >= maxSourceFiles}
                onClick={() => fileInput.current?.click()}
              >
                Choose files
              </button>
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                accept={sourceFileAccept}
                aria-label="Choose files"
                onChange={(event) => {
                  addFiles(event.target.files)
                  event.target.value = ''
                }}
              />
              <small>
                PDF, JPG, PNG or XLSX. Up to {maxSourceFiles} files, 8 MB each, 16 MB
                together.
              </small>
            </div>
            {files.length > 0 && (
              <ul className="source-file-list" aria-label="Chosen files">
                {files.map((file) => (
                  <li key={`${file.name}:${file.size}`}>
                    <span>{file.name}</span>
                    <small>{formatFileSize(file.size)}</small>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      disabled={busy}
                      onClick={() => {
                        setFiles((current) => current.filter((item) => item !== file))
                        setErrors({})
                        setRequestError(null)
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {errors.files && (
              <small className="parent-field-error" role="alert">
                {errors.files}
              </small>
            )}
          </div>
        ) : (
          <label className="source-field" htmlFor="source-text">
            {mode === 'note' ? 'Your note' : 'Document text'}
            <textarea
              id="source-text"
              rows={mode === 'note' ? 5 : 11}
              value={text}
              disabled={busy}
              placeholder={
                mode === 'note'
                  ? 'e.g. Bring a hat and water bottle on Friday.'
                  : 'Paste or type the full text here.'
              }
              aria-invalid={Boolean(errors.text)}
              aria-describedby="source-text-hint"
              onChange={(event) => setText(event.target.value)}
            />
            <small
              id="source-text-hint"
              className={errors.text ? 'parent-field-error' : ''}
            >
              {errors.text ||
                `${countCharacters(text).toLocaleString('en-CA')} of ${sourceTextLimits[mode].toLocaleString('en-CA')} characters`}
            </small>
          </label>
        )}

        <label className="integration-consent">
          <input
            type="checkbox"
            checked={approved}
            disabled={busy}
            onChange={(event) => setApproved(event.target.checked)}
          />
          <span>
            I want to add this to my family’s sources. It won’t change my calendar.
          </span>
        </label>
        {errors.approved && (
          <small className="parent-field-error" role="alert">
            {errors.approved}
          </small>
        )}
        {requestError && (
          <p className="parent-form-message is-error" role="alert">
            {getSourceErrorMessage(requestError)}{' '}
            {isFile && canTypeInstead(requestError) && (
              <button
                type="button"
                className="text-button"
                onClick={() => changeMode('typed_document')}
              >
                Type it instead
              </button>
            )}
          </p>
        )}
        <button className="button small-parent-button" type="submit" disabled={busy}>
          {busy ? (isFile ? 'Uploading…' : 'Saving…') : 'Add source'}
        </button>
      </form>
    </section>
  )
}
