import { apiDownload, apiRequest, jsonBody } from '../../../services/apiClient'

const sourcePath = (sourceId, suffix = '') =>
  `/api/sources/${encodeURIComponent(sourceId)}${suffix}`

export async function listSources({ limit = 20, cursor } = {}) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (cursor) query.set('cursor', cursor)
  const payload = await apiRequest(`/api/sources?${query}`)
  return payload.data
}

export async function getSource(sourceId) {
  const payload = await apiRequest(sourcePath(sourceId))
  return payload.data.source
}

export async function createTextSource({ kind, title, text }) {
  const payload = await apiRequest('/api/sources', {
    method: 'POST',
    body: jsonBody({
      kind,
      ...(title?.trim() ? { title: title.trim() } : {}),
      text,
      submissionApproved: true,
    }),
  })
  return payload.data.source
}

export async function uploadSourceFiles({ title, files }) {
  const form = new FormData()
  form.append('kind', 'file')
  if (title?.trim()) form.append('title', title.trim())
  form.append('submissionApproved', 'true')
  files.forEach((file) => form.append('files', file, file.name))
  const payload = await apiRequest('/api/sources/upload', { method: 'POST', body: form })
  return payload.data.source
}

export async function setSourceContentApproval(sourceId, contentApproved) {
  const payload = await apiRequest(sourcePath(sourceId, '/content-approval'), {
    method: 'POST',
    body: jsonBody({ contentApproved }),
  })
  return payload.data.approval
}

export async function getSourceContent(sourceId, { signal } = {}) {
  const payload = await apiRequest(sourcePath(sourceId, '/content'), { signal })
  return payload.data.content
}

export function downloadSourceAttachment(sourceId, attachmentId) {
  return apiDownload(
    sourcePath(sourceId, `/attachments/${encodeURIComponent(attachmentId)}/download`),
  )
}
