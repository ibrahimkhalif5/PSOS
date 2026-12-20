import { describe, expect, it } from 'vitest'
import { resolveApiBaseUrl } from './apiClient'

describe('API base URL configuration', () => {
  it('uses the local backend default only during development', () => {
    expect(resolveApiBaseUrl('', true)).toBe('http://localhost:4000')
  })

  it('requires an explicitly configured production backend origin', () => {
    expect(() => resolveApiBaseUrl('', false)).toThrow(
      'VITE_API_BASE_URL must be configured for production.',
    )
  })

  it('uses the current secure origin when frontend and API are deployed together', () => {
    expect(
      resolveApiBaseUrl('', false, 'https://parentsos.example/'),
    ).toBe('https://parentsos.example')
  })

  it('accepts a secure production API origin and removes its trailing slash', () => {
    expect(
      resolveApiBaseUrl('https://api.example.test/', false),
    ).toBe('https://api.example.test')
  })

  it.each([
    'http://api.example.test',
    'http://localhost:4000',
    'https://localhost:4000',
    'https://api.example.test/v1',
    'not a URL',
  ])('rejects unsafe or malformed production API URLs: %s', (url) => {
    expect(() => resolveApiBaseUrl(url, false)).toThrow()
  })
})
