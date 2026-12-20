export function closeLegalPolicyOnEscape(event, onClose) {
  event.preventDefault()
  onClose()
}

export function closeLegalPolicyOnBackdrop(event, dialog, onClose) {
  if (event.target !== dialog) return false
  onClose()
  return true
}
