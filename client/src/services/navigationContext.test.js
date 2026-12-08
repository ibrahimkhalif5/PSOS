import { describe, expect, it } from 'vitest'
import { getContextualBackLabel, getReturnNavigationState, getSafeInternalLocation } from './navigationContext'

describe('safe contextual navigation', () => {
  it('preserves a safe internal path, query and fragment', () => {
    const location = { pathname: '/parent/settings', search: '?section=privacy', hash: '#data' }
    expect(getSafeInternalLocation(location)).toEqual(location)
    expect(getReturnNavigationState(location).returnTo).toEqual(location)
    expect(getContextualBackLabel(location)).toBe('Back to Account Settings')
  })

  it('rejects external and protocol-relative return destinations', () => {
    expect(getSafeInternalLocation('https://outside.example/path', '/login')).toEqual({ pathname: '/login', search: '', hash: '' })
    expect(getSafeInternalLocation('//outside.example/path', '/')).toEqual({ pathname: '/', search: '', hash: '' })
  })

  it('falls back to a public page for malformed locations', () => {
    expect(getSafeInternalLocation({ pathname: '/register', search: 'https://outside.example' }, '/')).toEqual({ pathname: '/', search: '', hash: '' })
    expect(getContextualBackLabel({ pathname: '/not-a-known-page' })).toBe('Back to Home')
  })
})
