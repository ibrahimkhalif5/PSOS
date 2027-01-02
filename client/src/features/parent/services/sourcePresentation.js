export const sourceTextLimits = { note: 5_000, typed_document: 50_000 }
export const sourceTitleLimit = 200
export const maxSourceFiles = 3
export const maxSourceFileBytes = 8 * 1024 * 1024
// The API limits the whole request to 16 MiB, so leave room for the form fields.
export const maxSourceUploadBytes = 16 * 1024 * 1024 - 64 * 1024
export const sourceFileAccept = '.pdf,.jpg,.jpeg,.png,.xlsx'

const supportedExtension = /\.(pdf|jpe?g|png|xlsx)$/i

export function countCharacters(value) {
  return Array.from(value).length
}

export function getTextSourceErrors({ kind, title, text, approved }) {
  const errors = {}
  const limit = sourceTextLimits[kind]
  if (!text.trim()) errors.text = 'Type or paste something to add.'
  else if (countCharacters(text) > limit)
    errors.text = `Use ${limit.toLocaleString('en-CA')} characters or fewer.`
  if (countCharacters(title.trim()) > sourceTitleLimit)
    errors.title = `Use ${sourceTitleLimit} characters or fewer.`
  if (!approved) errors.approved = 'Confirm that you want to add this source.'
  return errors
}

export function getFileSelectionError(files) {
  if (files.length > maxSourceFiles)
    return `Choose up to ${maxSourceFiles} files at a time.`
  const unsupported = files.find((file) => !supportedExtension.test(file.name))
  if (unsupported)
    return `${unsupported.name} isn’t supported. Use PDF, JPG, PNG or XLSX.`
  const empty = files.find((file) => file.size === 0)
  if (empty) return `${empty.name} is empty. Choose another file.`
  const oversized = files.find((file) => file.size > maxSourceFileBytes)
  if (oversized) return `${oversized.name} is larger than 8 MB.`
  if (files.reduce((total, file) => total + file.size, 0) > maxSourceUploadBytes) {
    return 'These files are larger than 16 MB together. Add them separately.'
  }
  return ''
}

export function getFileSourceErrors({ title, files, approved }) {
  const errors = {}
  if (!files.length) errors.files = 'Choose at least one file.'
  else {
    const selectionError = getFileSelectionError(files)
    if (selectionError) errors.files = selectionError
  }
  if (countCharacters(title.trim()) > sourceTitleLimit)
    errors.title = `Use ${sourceTitleLimit} characters or fewer.`
  if (!approved) errors.approved = 'Confirm that you want to add this source.'
  return errors
}

const sourceErrorMessages = {
  HOUSEHOLD_NOT_FOUND: 'Set up your household in My Family before adding sources.',
  HOUSEHOLD_OWNER_REQUIRED: 'Only the household owner can view and add sources.',
  SOURCE_DUPLICATE: 'You already added this one, so nothing new was saved.',
  SOURCE_NOT_FOUND: 'This source is no longer available.',
  ATTACHMENT_NOT_FOUND: 'This file is no longer available.',
  PAYLOAD_TOO_LARGE: 'That’s too large. Use up to 3 files, 8 MB each and 16 MB together.',
  UNSUPPORTED_FILE_TYPE: 'This file type isn’t supported. Use PDF, JPG, PNG or XLSX.',
  FILE_UNREADABLE:
    'We couldn’t read this file. It may be damaged. You can type the contents instead.',
  FILE_PASSWORD_PROTECTED:
    'This file is password-protected. Remove the password, or type the contents instead.',
  FILE_UNSAFE:
    'This file didn’t pass our safety check, so it wasn’t saved. You can type the contents instead.',
  SCANNER_UNAVAILABLE:
    'We can’t safety-check files right now. Try again later, or type the contents instead.',
  STORAGE_UNAVAILABLE:
    'File uploads aren’t available right now. You can type the contents instead.',
  UPLOAD_TIMEOUT: 'The upload took too long. Check your connection and try again.',
  UPLOAD_LIMIT: 'Too many files at once. Wait a minute, then try again.',
  CONTENT_APPROVAL_REQUIRED: 'Approve this email before opening it.',
  GMAIL_MESSAGE_UNAVAILABLE: 'The original email is no longer in Gmail.',
  GMAIL_ACCESS_CHANGED: 'Your Gmail settings changed, so this email can’t be opened.',
  GMAIL_RECONNECT_REQUIRED:
    'Reconnect this Gmail account in Connected Accounts to continue.',
  GMAIL_CONTENT_TIMEOUT: 'Gmail took too long to respond. Try again.',
  GMAIL_CONTENT_LIMIT: 'Another email is still opening. Wait a moment, then try again.',
  GMAIL_RATE_LIMITED: 'Gmail is busy right now. Try again in a few minutes.',
  GMAIL_CONTENT_UNAVAILABLE: 'Gmail is temporarily unavailable. Try again shortly.',
  GMAIL_INTEGRATION_NOT_CONFIGURED:
    'Gmail isn’t available right now. Please try again later.',
}

const typeInsteadCodes = new Set([
  'FILE_UNREADABLE',
  'FILE_PASSWORD_PROTECTED',
  'FILE_UNSAFE',
  'SCANNER_UNAVAILABLE',
  'STORAGE_UNAVAILABLE',
  'UNSUPPORTED_FILE_TYPE',
])

export function getSourceErrorMessage(error) {
  if (sourceErrorMessages[error?.code]) return sourceErrorMessages[error.code]
  if (error?.status === 401) return 'Your session has expired. Sign in again and retry.'
  if (error?.code === 'VALIDATION_ERROR')
    return 'Check the details you entered and try again.'
  if (error?.status === undefined && error?.message) return error.message
  return 'Something went wrong. Please try again.'
}

const blockedDownloadCodes = new Set([
  'FILE_UNREADABLE',
  'FILE_PASSWORD_PROTECTED',
  'FILE_UNSAFE',
  'UNSUPPORTED_FILE_TYPE',
  'PAYLOAD_TOO_LARGE',
])

export function getDownloadErrorMessage(error) {
  if (blockedDownloadCodes.has(error?.code))
    return 'This file didn’t pass our checks, so it can’t be downloaded here.'
  if (error?.code === 'SCANNER_UNAVAILABLE' || error?.code === 'STORAGE_UNAVAILABLE') {
    return 'Files can’t be downloaded right now. Try again later.'
  }
  return getSourceErrorMessage(error)
}

export function canTypeInstead(error) {
  return typeInsteadCodes.has(error?.code)
}

const kindLabels = {
  note: 'Note',
  typed_document: 'Typed document',
  file: 'Uploaded file',
  gmail_email: 'Gmail message',
}

export function getSourceKindLabel(kind) {
  return kindLabels[kind] || 'Source'
}

export function formatSourceDate(value) {
  const date = new Date(value)
  return !value || Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-CA', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(date)
}

export function getSourceTitle(source) {
  if (source.title) return source.title
  if (source.kind === 'gmail_email')
    return `Email received ${formatSourceDate(source.receivedAt)}`.trim()
  return `Untitled ${getSourceKindLabel(source.kind).toLowerCase()}`
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const attachmentNotes = {
  unsupported: 'This file type can’t be opened here.',
  too_large: 'Larger than 8 MB.',
  unavailable: 'Not available from Gmail.',
  calendar: 'Calendar invitation. Open it in Gmail.',
}

export function getEmailAttachmentNote(status) {
  return attachmentNotes[status] || ''
}
