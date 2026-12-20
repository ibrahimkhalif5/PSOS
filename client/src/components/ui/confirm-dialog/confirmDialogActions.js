export function runConfirmDialogSecondaryAction(secondaryAction, onOpenChange) {
  if (typeof secondaryAction?.onSelect !== 'function') return false
  secondaryAction.onSelect()
  onOpenChange(false)
  return true
}
