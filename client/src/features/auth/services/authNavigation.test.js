import { describe, expect, it } from 'vitest'
import { getParentReturnPath, getPostLoginNavigation, getRegistrationVerificationNavigation } from './authNavigation'

describe('authentication navigation', () => {
  it('returns to the original invitation, preserving its token fragment after login', () => {
    expect(getParentReturnPath({
      pathname: '/accept-invitation',
      search: '',
      hash: '#token=invitation-token',
    })).toBe('/accept-invitation#token=invitation-token')
  })

  it('keeps the invitation return location through registration and email verification', () => {
    const from = {
      pathname: '/accept-invitation',
      search: '?source=email',
      hash: '#token=invitation-token',
    }

    expect(getRegistrationVerificationNavigation('alex+parent@example.com', from)).toEqual({
      to: '/verify-email?registered=1&email=alex%2Bparent%40example.com',
      state: { from },
    })
  })

  it('uses the parent dashboard as the default after an ordinary sign in', () => {
    expect(getParentReturnPath(undefined)).toBe('/parent/dashboard')
  })

  it('returns to account settings with the deletion selection after reauthentication', () => {
    const resumeAccountDeletion = {
      scope: 'household',
      reason: 'privacy_concerns',
      deletionConfirmed: true,
    }

    expect(getPostLoginNavigation(
      { pathname: '/parent/settings' },
      resumeAccountDeletion,
      1_800_000_000_000,
    )).toEqual({
      to: '/parent/settings',
      replace: true,
      state: {
        resumeAccountDeletion,
        recentAuthenticationAt: 1_800_000_000_000,
      },
    })
  })
})
