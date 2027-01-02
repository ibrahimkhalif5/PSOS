import { requiresCurrentPassword } from '../services/accountDeletionReauthentication'

export function getAccountDeletionCurrentPasswordError(
  registrationMethod,
  currentPassword,
) {
  if (!requiresCurrentPassword(registrationMethod)) return ''
  return typeof currentPassword === 'string' && currentPassword.length > 0
    ? ''
    : 'Enter your current password to confirm account deletion.'
}

export function buildAccountDeletionRequest(input) {
  return {
    confirmDeletion: input.confirmDeletion,
    scope: input.scope,
    reason: input.reason,
    ...(input.currentPassword ? { currentPassword: input.currentPassword } : {}),
  }
}
