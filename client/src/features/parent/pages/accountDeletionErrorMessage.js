export function accountDeletionErrorMessage(error = {}) {
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'That password is incorrect. Check it and try again.'
    case 'RECENT_AUTHENTICATION_REQUIRED':
      return 'Enter your current password to confirm deletion. If you use Google, sign in again to continue.'
    case 'GOOGLE_REAUTHENTICATION_REQUIRED':
      return 'Sign in again with the same Google account to continue deleting your account.'
    case 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED':
      return 'You still have access to a shared household. Ask the primary owner to remove you in Family settings, then return here and try again.'
    case 'HOUSEHOLD_OWNER_REQUIRED':
      return 'Only the primary household owner can delete a household. Choose “Delete my account” if you do not own a household.'
    case 'SHARED_HOUSEHOLD_DELETION_BLOCKED':
      return 'Remove co-parent access in Family settings, then return to Account Settings and try again.'
    case 'ACCOUNT_DELETION_RATE_LIMITED':
      return 'You’ve tried to delete your account several times. Please wait before trying again.'
    case 'VALIDATION_ERROR':
      return 'Check the deletion details and try again.'
    case 'ORIGIN_NOT_ALLOWED':
      return 'This request could not be completed. Refresh Account Settings and try again.'
    case 'UNAUTHENTICATED':
      return 'Your session has ended. Sign in again, then return to Account Settings.'
    default:
      return 'We could not delete your account right now. Please try again later. If the problem continues, contact ParentSOS support.'
  }
}
