import { describe, expect, it } from 'vitest'
import { readOAuthPopupResult } from '../services/oauthPopupCompletion'

describe('OAuth popup completion bridge payload', () => {
  it('accepts a correlated safe provider result without credentials', () => {
    expect(readOAuthPopupResult(
      '?flowId=123e4567-e89b-42d3-a456-426614174000&provider=gmail&intent=connect&status=success',
    )).toEqual({
      type: 'parentsos:oauth-callback',
      flowId: '123e4567-e89b-42d3-a456-426614174000',
      provider: 'gmail',
      intent: 'connect',
      status: 'success',
    })
  })

  it('rejects invalid flow IDs, providers, and token-like error fields', () => {
    expect(readOAuthPopupResult(
      '?flowId=bad&provider=gmail&intent=connect&status=success',
    )).toBeNull()
    expect(readOAuthPopupResult(
      '?flowId=123e4567-e89b-42d3-a456-426614174000&provider=microsoft&intent=connect&status=success',
    )).toBeNull()
    expect(readOAuthPopupResult(
      '?flowId=123e4567-e89b-42d3-a456-426614174000&provider=calendar&intent=write&status=failure&code=access_token_secret',
    )).toBeNull()
  })
})
