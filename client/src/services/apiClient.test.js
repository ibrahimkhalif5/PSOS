import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiDownload, apiRequest, resolveApiBaseUrl } from './apiClient'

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

describe('API requests', () => {
  afterEach(() => vi.unstubAllGlobals())

  function stubFetch(response) {
    const fetchMock = vi.fn().mockResolvedValue(response)
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('sends JSON bodies as JSON but lets the browser label file uploads', async () => {
    const fetchMock = stubFetch(new Response('{"data":{}}', { status: 200 }))
    await apiRequest('/api/test', { method: 'POST', body: '{}' })
    expect(fetchMock.mock.calls[0][1].headers).toEqual({ 'Content-Type': 'application/json' })

    fetchMock.mockResolvedValue(new Response('{"data":{}}', { status: 201 }))
    await apiRequest('/api/test', { method: 'POST', body: new FormData() })
    expect(fetchMock.mock.calls[1][1].headers).toEqual({})
    expect(fetchMock.mock.calls[1][1].credentials).toBe('include')
  })

  it('returns file contents and keeps API error codes for failed downloads', async () => {
    const fetchMock = stubFetch(new Response('file-bytes', { status: 200 }))
    expect(await (await apiDownload('/api/file')).text()).toBe('file-bytes')

    fetchMock.mockResolvedValue(new Response('{"error":{"code":"ATTACHMENT_NOT_FOUND","message":"Gone"}}', { status: 404 }))
    await expect(apiDownload('/api/file')).rejects.toMatchObject({ status: 404, code: 'ATTACHMENT_NOT_FOUND' })
  })
})
