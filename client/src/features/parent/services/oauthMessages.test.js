import { describe, expect, it } from 'vitest'
import { getOAuthCallbackFailureMessage, getOAuthPopupClosedMessage } from './oauthMessages'

describe('Google OAuth user-facing errors', () => {
  it('explains provider cancellation and expired state separately', () => {
    const cancellation = getOAuthCallbackFailureMessage('gmail', { code: 'GMAIL_AUTHORIZATION_CANCELLED' })
    expect(cancellation)
      .toContain('authorization was cancelled')
    expect(cancellation).toContain('No connection was added')
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'INVALID_OAUTH_STATE' }))
      .toContain('may have expired')
  })

  it('uses a safe retry message after callback failures close the popup', () => {
    expect(getOAuthCallbackFailureMessage('gmail', { code: 'GMAIL_OAUTH_FAILED' }))
      .toContain('Please try again')
  })

  it.each([
    ['gmail', 'GMAIL_REDIRECT_URI_MISMATCH', 'callback URL'],
    ['calendar', 'CALENDAR_OAUTH_CLIENT_REJECTED', 'client ID and secret'],
    ['gmail', 'GMAIL_AUTHORIZATION_CODE_INVALID', 'expired or was already used'],
    ['calendar', 'CALENDAR_SCOPE_MISSING', 'did not grant'],
    ['gmail', 'GMAIL_TOKEN_VALIDATION_FAILED', 'usable Gmail authorization token'],
    ['gmail', 'GMAIL_PROFILE_LOOKUP_FAILED', 'account profile'],
    ['calendar', 'CALENDAR_CONNECTION_SAVE_FAILED', 'could not save the connection'],
    ['gmail', 'GMAIL_ACCOUNT_ALREADY_LINKED', 'different ParentsOS account'],
    ['calendar', 'CALENDAR_SESSION_PERSISTENCE_FAILED', 'secure authorization session']
  ])('explains %s callback failure %s without provider internals', (provider, code, text) => {
    const message = getOAuthCallbackFailureMessage(provider, { code })
    expect(message).toContain(text)
    expect(message).not.toContain('access_token')
  })

  it('explains incremental Calendar write consent outcomes', () => {
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'CALENDAR_WRITE_SCOPE_MISSING' }))
      .toContain('Calendar changes are not allowed yet')
    expect(getOAuthCallbackFailureMessage('calendar', { code: 'CALENDAR_WRITE_AUTHORIZATION_CANCELLED' }))
      .toContain('nothing was changed')
    expect(getOAuthPopupClosedMessage('calendar', true, 'write'))
      .toContain('calendar changes are not allowed yet')
  })

  it('distinguishes a closed authorization popup from a timeout', () => {
    expect(getOAuthPopupClosedMessage('calendar', true)).toContain('No new connection was added')
    expect(getOAuthPopupClosedMessage('gmail', false, 'connect', true)).toContain('Try again or skip this step')
    expect(getOAuthPopupClosedMessage('gmail', false)).toContain('Finish Gmail authorization')
  })

  it('does not expose raw authorization errors', () => {
    expect(getOAuthCallbackFailureMessage('gmail', {
      message: 'OAuth state mismatch at server/session.ts',
    })).toBe('Gmail authorization could not be completed. Try again or skip this step.')
  })
})
