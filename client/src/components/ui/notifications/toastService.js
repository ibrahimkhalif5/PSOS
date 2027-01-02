import { createElement } from 'react'
import { toast } from 'sonner'
import { ParentSOSToast } from './ParentSOSToast'

const DEFAULT_DURATION = 3500
const ERROR_DURATION = 8000
let loadingSequence = 0

// Errors that are still open
const openErrors = new Set()

// Close old errors
export function clearErrors() {
  openErrors.forEach((id) => toast.dismiss(id))
  openErrors.clear()
}

function notify(type, title, description, options = {}) {
  const id = options.id ?? `parentsos-${type}-${title}-${description || ''}`

  // This message replaces any message with the same id
  openErrors.delete(id)
  // A new try or a success closes old errors
  if (type === 'loading' || type === 'success') clearErrors()
  if (type === 'error') openErrors.add(id)

  // Errors stay longer so there is time to read them
  const defaultDuration = type === 'error' ? ERROR_DURATION : DEFAULT_DURATION

  toast.custom(
    (toastId) =>
      createElement(ParentSOSToast, {
        toastId,
        type,
        title,
        description,
        duration: options.duration ?? defaultDuration,
      }),
    {
      id,
      duration: Infinity,
      dismissible: true,
      className: 'ps-toast-host',
      unstyled: true,
    },
  )
  return id
}

export function showSuccess(title, description, options) {
  return notify('success', title, description, options)
}

export function showError(title, description, options) {
  return notify('error', title, description, options)
}

export function showWarning(title, description, options) {
  return notify('warning', title, description, options)
}

export function showInfo(title, description, options) {
  return notify('info', title, description, options)
}

export function showLoading(title, description) {
  const id = `parentsos-loading-${Date.now()}-${++loadingSequence}`
  notify('loading', title, description, { id, duration: Infinity })
  return id
}

export function updateToast(id, type, title, description) {
  return notify(type, title, description, { id })
}

export function dismissToast(id) {
  toast.dismiss(id)
}
