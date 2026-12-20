import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialogSecondaryAction } from './ConfirmDialog'
import { runConfirmDialogSecondaryAction } from './confirmDialogActions'

describe('ConfirmDialog secondary action', () => {
  it('renders the optional action alongside the existing cancel and confirm buttons', () => {
    const markup = renderToStaticMarkup(createElement(ConfirmDialogSecondaryAction, {
      disabled: false,
      onOpenChange: vi.fn(),
      action: {
        label: 'Transfer information to another co-parent',
        badge: 'Coming soon',
        onSelect: vi.fn(),
      },
    }))

    expect(markup).toContain('Transfer information to another co-parent')
    expect(markup).toContain('Coming soon')
  })

  it('runs the secondary action and closes the dialog without confirming deletion', () => {
    const onSelect = vi.fn()
    const onOpenChange = vi.fn()

    expect(runConfirmDialogSecondaryAction({
      label: 'Transfer information to another co-parent',
      badge: 'Coming soon',
      onSelect,
    }, onOpenChange)).toBe(true)
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does nothing if a secondary action is not provided', () => {
    const onOpenChange = vi.fn()
    expect(runConfirmDialogSecondaryAction(undefined, onOpenChange)).toBe(false)
    expect(onOpenChange).not.toHaveBeenCalled()
  })

  it('keeps the existing confirmation callbacks independent', () => {
    const onConfirm = vi.fn()
    const secondaryAction = {
      label: 'Transfer information to another co-parent',
      badge: 'Coming soon',
      onSelect: vi.fn(),
    }

    runConfirmDialogSecondaryAction(secondaryAction, vi.fn())
    expect(onConfirm).not.toHaveBeenCalled()
    expect(secondaryAction.onSelect).toHaveBeenCalledOnce()
  })
})
