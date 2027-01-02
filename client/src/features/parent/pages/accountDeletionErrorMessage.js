export function accountDeletionErrorMessage(error = {}) {
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'That password is incorrect. Check it and try again.'
    case 'RECENT_AUTHENTICATION_REQUIRED':
      return 'Enter your current password to confirm deletion. If you use Google, sign in again to continue.'
    case 'GOOGLE_REAUTHENTICATION_REQUIRED':
      return 'Sign in again with the same Google account to continue deleting your account.'
    case 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED':
      return 'You’re still connected to a family. Ask the primary parent to remove you in My Family, then try again.'
    case 'HOUSEHOLD_OWNER_REQUIRED':
      return 'Only the primary parent can delete a family. Reload this page and try again.'
    case 'SHARED_HOUSEHOLD_DELETION_BLOCKED':
      return 'Another parent is still connected. Remove them in My Family, then try again.'
    case 'ACCOUNT_DELETION_RATE_LIMITED':
      return 'You’ve tried to delete your account several times. Please wait before trying again.'
    case 'VALIDATION_ERROR':
      return 'Check the deletion details and try again.'
    case 'ORIGIN_NOT_ALLOWED':
      return 'This request could not be completed. Refresh Account Settings and try again.'
    case 'UNAUTHENTICATED':
      return 'Your session has ended. Sign in again, then return to Account Settings.'
    default:
      return 'We could not delete your account right now. Please try again later. If the problem continues, contact ParentsOS support.'
  }
}
