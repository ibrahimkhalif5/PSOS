// Privacy and terms pop-up
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { PrivacyPolicyContent } from './PrivacyPolicyContent'
import { TermsOfUseContent } from './TermsOfUseContent'
import {
  closeLegalPolicyOnBackdrop,
  closeLegalPolicyOnEscape,
} from './legalPolicyDialogEvents'
// Link that opens the pop-up
export function LegalPolicyTrigger({ policyType, onOpen, className, children }) {
  return (
    <button
      type="button"
      className={className}
      aria-haspopup="dialog"
      aria-controls="legal-policy-dialog"
      onClick={(event) => onOpen?.(policyType, event.currentTarget)}
    >
      {children}
    </button>
  )
}

// The pop-up
export function LegalPolicyDialog({
  policyType,
  onClose,
  onPolicyTypeChange,
  triggerRef,
}) {
  const dialogRef = useRef(null)
  const closeButtonRef = useRef(null)
  const policyBodyRef = useRef(null)
  const isOpen = Boolean(policyType)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!isOpen || !dialog) return undefined

    const triggerElement = triggerRef?.current
    const body = document.body
    const root = document.documentElement
    const previousBodyOverflow = body.style.overflow
    const previousBodyPosition = body.style.position
    const previousBodyTop = body.style.top
    const previousBodyWidth = body.style.width
    const previousRootOverflow = root.style.overflow
    const scrollY = window.scrollY

    if (!dialog.open) dialog.showModal()
    body.style.overflow = 'hidden'
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.width = '100%'
    root.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    return () => {
      if (dialog.open) dialog.close()
      body.style.overflow = previousBodyOverflow
      body.style.position = previousBodyPosition
      body.style.top = previousBodyTop
      body.style.width = previousBodyWidth
      root.style.overflow = previousRootOverflow
      triggerElement?.focus({ preventScroll: true })
      window.scrollTo(0, scrollY)
    }
  }, [isOpen, triggerRef])

  useEffect(() => {
    if (policyType) policyBodyRef.current?.scrollTo({ top: 0 })
  }, [policyType])

  if (!policyType) return null

  const isPrivacy = policyType === 'privacy'
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Use'

  return (
    <dialog
      ref={dialogRef}
      id="legal-policy-dialog"
      className="privacy-policy-dialog legal-policy-dialog"
      aria-modal="true"
      aria-labelledby="legal-policy-dialog-title"
      onCancel={(event) => closeLegalPolicyOnEscape(event, onClose)}
      onClick={(event) => closeLegalPolicyOnBackdrop(event, dialogRef.current, onClose)}
    >
      <div className="privacy-policy-dialog__surface">
        <header className="privacy-policy-dialog__header">
          <div>
            <p className="parent-eyebrow">PARENTSOS LEGAL INFORMATION</p>
            <h2 id="legal-policy-dialog-title">{title}</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="privacy-policy-dialog__close"
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div
          ref={policyBodyRef}
          className="privacy-policy-dialog__body"
          tabIndex={0}
          aria-label={`${title} text`}
        >
          <div className="legal-copy privacy-policy-dialog__copy">
            {isPrivacy ? (
              <PrivacyPolicyContent />
            ) : (
              <TermsOfUseContent
                onPrivacyPolicyClick={() => onPolicyTypeChange?.('privacy')}
              />
            )}
          </div>
        </div>
        <footer className="privacy-policy-dialog__footer">
          <span>
            Review the complete policy, then close to return to your current page.
          </span>
          <button type="button" className="button small-parent-button" onClick={onClose}>
            Close policy
          </button>
        </footer>
      </div>
    </dialog>
  )
}
