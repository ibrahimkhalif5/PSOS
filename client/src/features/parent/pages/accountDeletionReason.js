export const ACCOUNT_DELETION_REASON_EXPLANATION_MAX_LENGTH = 1000

export function updateAccountDeletionReason(current, reason) {
  return {
    reason,
    reasonExplanation: current.reason === 'other' && reason === 'other'
      ? current.reasonExplanation
      : '',
  }
}

export function accountDeletionReasonExplanationError(reason, explanation) {
  if (reason === 'other' && !explanation.trim()) {
    return 'Please provide a brief explanation before continuing.'
  }
  return ''
}

export function buildAccountDeletionRequest({
  scope,
  reason,
  reasonExplanation,
  currentPassword,
}) {
  return {
    confirmDeletion: true,
    scope,
    reason,
    ...(reason === 'other' ? { reasonExplanation: reasonExplanation.trim() } : {}),
    ...(currentPassword ? { currentPassword } : {}),
  }
}
