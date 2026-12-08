import { describe, expect, it } from 'vitest'
import { isValidPasswordResetToken, resolvePasswordResetToken } from './passwordResetToken'

const validToken = 'A'.repeat(43)

describe('password reset link tokens', () => {
  it('reads the token query parameter used by reset emails', () => {
    expect(resolvePasswordResetToken(new URLSearchParams(`token=${validToken}`))).toBe(validToken)
  })

  it('supports the legacy route parameter and prefers a query token when both exist', () => {
    expect(resolvePasswordResetToken(new URLSearchParams(), validToken)).toBe(validToken)
    expect(resolvePasswordResetToken(new URLSearchParams(`token=${validToken}`), 'legacy-token')).toBe(validToken)
  })

  it('accepts only the backend URL-safe 43-character token format', () => {
    expect(isValidPasswordResetToken(validToken)).toBe(true)
    expect(isValidPasswordResetToken(`${validToken}!`)).toBe(false)
    expect(isValidPasswordResetToken('short')).toBe(false)
  })
})
