import { requiresCurrentPassword } from '../services/accountDeletionReauthentication'

export const ACCOUNT_DELETION_EXPLANATION_MAX_LENGTH = 2_000

export function getAccountDeletionCurrentPasswordError(registrationMethod, currentPassword) {
  if (!requiresCurrentPassword(registrationMethod)) return ''
  return typeof currentPassword === 'string' && currentPassword.length > 0
    ? ''
    : 'Enter your current password to confirm account deletion.'
}

export function changeAccountDeletionReason(feedback, reason) {
  return {
    reason,
    explanation: reason === 'other' ? feedback.explanation : '',
  }
}

export function getAccountDeletionExplanationError(reason, explanation) {
  return reason === 'other' && !explanation.trim()
    ? 'Please tell us why you’re leaving before continuing.'
    : ''
}

export function buildAccountDeletionRequest(input) {
  return {
    confirmDeletion: input.confirmDeletion,
    scope: input.scope,
    reason: input.reason,
    ...(input.reason === 'other'
      ? { explanation: input.explanation.trim() }
      : {}),
    ...(input.currentPassword ? { currentPassword: input.currentPassword } : {}),
  }
}
