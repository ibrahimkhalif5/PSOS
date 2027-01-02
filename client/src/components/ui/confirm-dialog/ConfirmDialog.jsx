// Pop-up that asks "are you sure?"
import { useRef, useState } from 'react'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { CircleHelp, LoaderCircle, PencilLine, Trash2 } from 'lucide-react'
import { runConfirmDialogSecondaryAction } from './confirmDialogActions'

const confirmationIcons = {
  default: PencilLine,
  destructive: Trash2,
  general: CircleHelp,
}

// Extra button
export function ConfirmDialogSecondaryAction({ action, disabled = false, onOpenChange }) {
  function select() {
    if (disabled) return
    runConfirmDialogSecondaryAction(action, onOpenChange)
  }

  return (
    <button
      className="ps-confirm-secondary-action"
      type="button"
      onClick={select}
      disabled={disabled}
    >
      <span>{action.label}</span>
      {action.badge && <small>{action.badge}</small>}
    </button>
  )
}

// The pop-up
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmText = 'Continue',
  cancelText = 'Cancel',
  variant = 'general',
  eyebrow = 'Please confirm',
  onConfirm,
  onError,
  secondaryAction,
  isLoading = false,
  className = '',
  icon,
  footnote,
  children,
}) {
  const [submitting, setSubmitting] = useState(false)
  const submitLock = useRef(false)
  const Icon = icon || confirmationIcons[variant] || confirmationIcons.general
  const busy = submitting || isLoading

  async function confirm() {
    if (busy || submitLock.current) return
    submitLock.current = true
    setSubmitting(true)
    try {
      await onConfirm()
      onOpenChange(false)
    } catch (error) {
      onError?.(error)
      onOpenChange(false)
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  function handleOpenChange(nextOpen) {
    if (busy && !nextOpen) return
    onOpenChange(nextOpen)
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={handleOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="ps-confirm-overlay" />
        <AlertDialog.Content
          className={['ps-confirm-dialog', `ps-confirm-dialog--${variant}`, className]
            .filter(Boolean)
            .join(' ')}
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault()
          }}
          onPointerDownOutside={(event) => {
            if (busy) event.preventDefault()
          }}
        >
          <div className="ps-confirm-icon" aria-hidden="true">
            <Icon size={23} strokeWidth={2.2} />
          </div>
          <p className="ps-confirm-eyebrow">{eyebrow}</p>
          <AlertDialog.Title className="ps-confirm-title">{title}</AlertDialog.Title>
          <AlertDialog.Description className="ps-confirm-description">
            {description}
          </AlertDialog.Description>
          {children}
          {secondaryAction && (
            <ConfirmDialogSecondaryAction
              action={secondaryAction}
              disabled={busy}
              onOpenChange={onOpenChange}
            />
          )}
          <div className="ps-confirm-actions">
            <AlertDialog.Cancel asChild>
              <button
                className="ps-confirm-button ps-confirm-button--cancel"
                type="button"
                disabled={busy}
              >
                {cancelText}
              </button>
            </AlertDialog.Cancel>
            <button
              className="ps-confirm-button ps-confirm-button--confirm"
              type="button"
              onClick={confirm}
              disabled={busy}
              aria-busy={busy}
            >
              {busy && (
                <LoaderCircle
                  className="ps-confirm-spinner"
                  size={16}
                  aria-hidden="true"
                />
              )}
              {busy ? 'Please wait…' : confirmText}
            </button>
          </div>
          {footnote && <p className="ps-confirm-footnote">{footnote}</p>}
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
