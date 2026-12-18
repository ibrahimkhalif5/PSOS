import { describe, expect, it } from 'vitest'
import { getOAuthCallbackFailureMessage, getOAuthPopupClosedMessage } from './oauthMessages'

describe('Google OAuth user-facing errors', () => {
  it('explains provider cancellation and expired state separately', () => {
    expect(getOAuthCallbackFailureMessage('gmail', { code: 'GMAIL_AUTHORIZATION_CANCELLED' }))
      .toContain('authorization was cancelled')
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'INVALID_OAUTH_STATE' }))
      .toContain('may have expired')
  })

  it('uses the callback message when the backend reports a provider failure', () => {
    expect(getOAuthCallbackFailureMessage('gmail', { code: 'GMAIL_OAUTH_FAILED' }))
      .toContain('Check the message in the authorization window')
  })

  it('explains incremental Calendar write consent outcomes', () => {
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'CALENDAR_WRITE_SCOPE_MISSING' }))
      .toContain('did not grant event access')
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'CALENDAR_WRITE_AUTHORIZATION_CANCELLED' }))
      .toContain('was not approved')
    expect(getOAuthPopupClosedMessage('calendar', true, 'write'))
      .toContain('event access was not enabled')
  })

  it('distinguishes a closed authorization popup from a timeout', () => {
    expect(getOAuthPopupClosedMessage('calendar', true)).toContain('may have been cancelled')
    expect(getOAuthPopupClosedMessage('gmail', false)).toContain('wait timed out')
  })
})
