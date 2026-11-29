import { apiRequest, apiUrl, jsonBody } from '../../../services/apiClient'

export function getGmailAuthorizationUrl() {
  // Navigate a browser popup to the backend; Google returns to the backend callback.
  return apiUrl('/api/integrations/gmail/authorize')
}

export async function listGmailConnections() {
  const payload = await apiRequest('/api/integrations/gmail/connections')
  return payload.data.connections
}

export async function searchGmailSenders(connectionId, { search = '', limit = 25, pageToken } = {}) {
  const query = new URLSearchParams({ search, limit: String(limit) })
  if (pageToken) query.set('pageToken', pageToken)
  const payload = await apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}/senders?${query}`,
  )
  return payload.data
}

export async function listGmailLabels(connectionId, search = '') {
  const query = new URLSearchParams()
  if (search) query.set('search', search)
  const suffix = query.size ? `?${query}` : ''
  const payload = await apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}/labels${suffix}`,
  )
  return payload.data.labels
}

export async function getGmailPreferences(connectionId) {
  const payload = await apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}/preferences`,
  )
  return payload.data.preferences
}

export async function saveGmailPreferences(connectionId, preferences) {
  const payload = await apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}/preferences`,
    { method: 'PUT', body: jsonBody(preferences) },
  )
  return payload.data.preferences
}

export function disconnectGmail(connectionId) {
  return apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE' },
  )
}
