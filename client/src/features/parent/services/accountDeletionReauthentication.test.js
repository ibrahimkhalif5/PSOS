import { describe, expect, it } from 'vitest'
import {
  ACCOUNT_DELETION_AUTH_WINDOW_MS,
  getAccountDeletionReauthenticationNavigation,
  getAccountDeletionResumeState,
  getMatchingAccountDeletionResumeState,
  isDifferentDeletionAccount,
  hasRecentAuthentication,
  recordRecentAuthentication,
  requiresGoogleAccountDeletionReauthentication,
  requiresCurrentPassword,
} from './accountDeletionReauthentication'

function createStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
}

describe('account-deletion reauthentication', () => {
  it('uses the backend five-minute window for successful authentication timestamps', () => {
    const storage = createStorage()
    const authenticatedAt = 1_800_000_000_000

    expect(recordRecentAuthentication(authenticatedAt, storage)).toBe(true)
    expect(hasRecentAuthentication(authenticatedAt + ACCOUNT_DELETION_AUTH_WINDOW_MS, storage)).toBe(true)
    expect(hasRecentAuthentication(authenticatedAt + ACCOUNT_DELETION_AUTH_WINDOW_MS + 1, storage)).toBe(false)
    expect(hasRecentAuthentication(authenticatedAt - 1, storage)).toBe(false)
  })

  it('treats missing or malformed authentication timestamps as requiring reauthentication', () => {
    const storage = createStorage()

    expect(hasRecentAuthentication(1_800_000_000_000, storage)).toBe(false)
    storage.setItem('parentsos:recent-authentication-at', 'not-a-time')
    expect(hasRecentAuthentication(1_800_000_000_000, storage)).toBe(false)
  })

  it('can use the successful reauthentication timestamp carried back to settings', () => {
    const authenticatedAt = 1_800_000_000_000

    expect(hasRecentAuthentication(
      authenticatedAt + 1_000,
      null,
      authenticatedAt,
    )).toBe(true)
    expect(hasRecentAuthentication(
      authenticatedAt + ACCOUNT_DELETION_AUTH_WINDOW_MS + 1,
      null,
      authenticatedAt,
    )).toBe(false)
  })

  it('preserves a validated deletion choice while routing to forced sign-in', () => {
    expect(getAccountDeletionReauthenticationNavigation(
      { pathname: '/parent/settings', search: '?tab=privacy', hash: '#delete' },
      { scope: 'household', reason: 'privacy_concerns', deletionConfirmed: true, userId: 'original-user' },
    )).toEqual({
      to: '/login',
      replace: true,
      state: {
        from: { pathname: '/parent/settings', search: '?tab=privacy', hash: '#delete' },
        forceReauthenticationForDeletion: true,
        deletionUserId: 'original-user',
        accountDeletionResume: {
          scope: 'household',
          reason: 'privacy_concerns',
          deletionConfirmed: true,
        },
      },
    })
  })

  it('rejects invalid resume values rather than carrying arbitrary route state', () => {
    expect(getAccountDeletionResumeState({
      scope: 'unexpected',
      reason: 'privacy_concerns',
      deletionConfirmed: true,
    })).toBeNull()
    expect(getAccountDeletionResumeState({
      scope: 'account',
      reason: 'unexpected',
      deletionConfirmed: true,
    })).toBeNull()
  })

  it('requires a current-password field only for email-and-password accounts', () => {
    expect(requiresCurrentPassword('email_password')).toBe(true)
    expect(requiresCurrentPassword('google')).toBe(false)
    expect(requiresCurrentPassword('')).toBe(false)
  })

  it('recognizes the backend Google-specific reauthentication response', () => {
    expect(requiresGoogleAccountDeletionReauthentication(
      { code: 'GOOGLE_REAUTHENTICATION_REQUIRED' },
      'google',
    )).toBe(true)
    expect(requiresGoogleAccountDeletionReauthentication(
      { code: 'RECENT_AUTHENTICATION_REQUIRED' },
      'google',
    )).toBe(true)
    expect(requiresGoogleAccountDeletionReauthentication(
      { code: 'GOOGLE_REAUTHENTICATION_REQUIRED' },
      'email_password',
    )).toBe(false)
  })
})

describe('Google reauthentication account check', () => {
  const loginState = {
    forceReauthenticationForDeletion: true,
    deletionUserId: 'original-user',
    accountDeletionResume: { scope: 'account', reason: 'other', deletionConfirmed: true },
  }

  it('resumes deletion only for the account that started it', () => {
    expect(getMatchingAccountDeletionResumeState(loginState, 'original-user')).toEqual(loginState.accountDeletionResume)
    expect(getMatchingAccountDeletionResumeState(loginState, 'other-user')).toBeNull()
    expect(isDifferentDeletionAccount(loginState, 'other-user')).toBe(true)
    expect(isDifferentDeletionAccount(loginState, 'original-user')).toBe(false)
    expect(isDifferentDeletionAccount(null, 'any-user')).toBe(false)
  })
})
