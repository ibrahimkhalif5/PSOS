import { createElement } from 'react'
import { toast } from 'sonner'
import { ParentSOSToast } from './ParentSOSToast'

const DEFAULT_DURATION = 3500
let loadingSequence = 0

function notify(type, title, description, options = {}) {
  const id = options.id ?? `parentsos-${type}-${title}-${description || ''}`
  toast.custom((toastId) => createElement(ParentSOSToast, {
    toastId,
    type,
    title,
    description,
    duration: options.duration ?? DEFAULT_DURATION,
  }), {
    id,
    duration: Infinity,
    dismissible: true,
    className: 'ps-toast-host',
    unstyled: true,
  })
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
  return notify(type, title, description, { id, duration: DEFAULT_DURATION })
}

export function dismissToast(id) {
  toast.dismiss(id)
}
