import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../services/apiClient', () => ({
  apiRequest: vi.fn(),
  apiDownload: vi.fn(),
  jsonBody: vi.fn((value) => JSON.stringify(value)),
}))

import { apiDownload, apiRequest } from '../../../services/apiClient'
import { createTextSource, downloadSourceAttachment, getSource, getSourceContent, listSources, setSourceContentApproval, uploadSourceFiles } from './sourceService'

afterEach(() => vi.clearAllMocks())

describe('source service', () => {
  it('lists pages with the server cursor', async () => {
    apiRequest.mockResolvedValue({ data: { sources: [], nextCursor: null } })
    await listSources()
    await listSources({ limit: 5, cursor: 'abc_1' })
    expect(apiRequest.mock.calls.map(([path]) => path)).toEqual(['/api/sources?limit=20', '/api/sources?limit=5&cursor=abc_1'])
  })

  it('creates a text source with only the fields the API accepts', async () => {
    apiRequest.mockResolvedValue({ data: { source: { id: '1' } } })
    await createTextSource({ kind: 'note', title: '  ', text: 'Bring a hat' })
    expect(apiRequest).toHaveBeenCalledWith('/api/sources', {
      method: 'POST',
      body: JSON.stringify({ kind: 'note', text: 'Bring a hat', submissionApproved: true }),
    })
  })

  it('uploads files as multipart form data', async () => {
    apiRequest.mockResolvedValue({ data: { source: { id: '1' } } })
    const file = new File(['pdf'], 'form.pdf', { type: 'application/pdf' })
    await uploadSourceFiles({ title: ' Trip ', files: [file] })
    const [path, { method, body }] = apiRequest.mock.calls[0]
    expect([path, method]).toEqual(['/api/sources/upload', 'POST'])
    expect(body.get('kind')).toBe('file')
    expect(body.get('title')).toBe('Trip')
    expect(body.get('submissionApproved')).toBe('true')
    expect(body.getAll('files').map(({ name }) => name)).toEqual(['form.pdf'])
  })

  it('uses the detail, approval, content and download endpoints', async () => {
    apiRequest.mockResolvedValue({ data: { source: {}, approval: {}, content: {} } })
    await getSource('a/1')
    await setSourceContentApproval('a', false)
    await getSourceContent('a')
    await downloadSourceAttachment('a', 'g_1')
    expect(apiRequest.mock.calls.map(([path]) => path)).toEqual(['/api/sources/a%2F1', '/api/sources/a/content-approval', '/api/sources/a/content'])
    expect(apiRequest.mock.calls[1][1].body).toBe('{"contentApproved":false}')
    expect(apiDownload).toHaveBeenCalledWith('/api/sources/a/attachments/g_1/download')
  })
})
