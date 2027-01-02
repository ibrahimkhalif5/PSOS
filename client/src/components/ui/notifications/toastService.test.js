import { beforeEach, describe, expect, it, vi } from 'vitest'

const { custom, dismiss } = vi.hoisted(() => ({ custom: vi.fn(), dismiss: vi.fn() }))
vi.mock('sonner', () => ({ toast: { custom, dismiss } }))

import {
  clearErrors,
  showError,
  showLoading,
  showSuccess,
  showWarning,
  updateToast,
} from './toastService'

// Time the latest message stays open
function latestDuration() {
  return custom.mock.lastCall[0]('id').props.duration
}

describe('toast messages', () => {
  beforeEach(() => {
    clearErrors()
    custom.mockClear()
    dismiss.mockClear()
  })

  it('keeps errors open longer', () => {
    showError('Not saved')
    expect(latestDuration()).toBe(8000)
    updateToast('a', 'error', 'Not saved')
    expect(latestDuration()).toBe(8000)
  })

  it('closes other messages by themselves', () => {
    showSuccess('Saved')
    expect(latestDuration()).toBe(3500)
    showWarning('Please check')
    expect(latestDuration()).toBe(3500)
  })

  it('closes an old error on a new try', () => {
    const id = showError('Not saved')
    showLoading('Saving')
    expect(dismiss).toHaveBeenCalledWith(id)
  })

  it('does not close a message that changed from error to success', () => {
    updateToast('a', 'error', 'Not saved')
    updateToast('a', 'success', 'Saved')
    expect(dismiss).not.toHaveBeenCalled()
  })
})
