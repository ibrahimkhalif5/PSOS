import { describe, expect, it } from 'vitest'
import { getGoogleClientIdIssue, validateGoogleClientId } from './googleClientId'

const validClientId = '123456789-test_client.apps.googleusercontent.com'

describe('Google frontend Client ID configuration', () => {
  it('accepts a valid web Client ID without exposing it in diagnostics', () => {
    expect(validateGoogleClientId(validClientId)).toBe(validClientId)
    expect(getGoogleClientIdIssue(validClientId)).toBeNull()
  })

  it('reports a missing Client ID without attempting to load Google', () => {
    expect(getGoogleClientIdIssue('')?.code).toBe('missing-client-id')
  })

  it('rejects malformed or secret-like values as an invalid Client ID', () => {
    expect(getGoogleClientIdIssue('not-a-google-client-id')?.code).toBe('invalid-client-id')
    expect(getGoogleClientIdIssue('google-client-secret')?.message).not.toContain('google-client-secret')
  })
})
