export function accountDeletionErrorMessage(error = {}) {
  const backendMessage = typeof error.message === 'string' ? error.message.trim() : ''
  const details = error.details && typeof error.details === 'object'
    ? Object.values(error.details).filter((value) => typeof value === 'string').join(' ')
    : ''

  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return backendMessage || 'The current password is incorrect. Check it and try again.'
    case 'RECENT_AUTHENTICATION_REQUIRED':
      return 'Please verify your identity before deleting your account. Enter your current password or sign in again.'
    case 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED':
      return 'Your account is still linked to a shared household. Ask the primary owner to remove you before deleting your account.'
    case 'HOUSEHOLD_OWNER_REQUIRED':
      return 'Only the primary household owner can delete this household. Contact the owner for help.'
    case 'SHARED_HOUSEHOLD_DELETION_BLOCKED':
      return 'Your account can’t be deleted while another adult is part of the household. Please contact ParentSOS support for help.'
    case 'ACCOUNT_DELETION_RATE_LIMITED':
      return 'You’ve tried to delete your account too many times. Please wait and try again later.'
    default:
      return [backendMessage, details].filter(Boolean).join(' ') || 'The account could not be deleted. Please try again.'
  }
}
