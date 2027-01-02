import { apiRequest, apiUrl, jsonBody } from '../../../services/apiClient'

export function getGmailAuthorizationUrl() {
  // Navigate a browser popup to the backend; Google returns to the backend callback.
  return apiUrl('/api/integrations/gmail/authorize')
}

export async function listGmailConnections() {
  const payload = await apiRequest('/api/integrations/gmail/connections')
  return payload.data.connections
}

export async function searchGmailSenders(
  connectionId,
  { search = '', limit = 25, pageToken } = {},
) {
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

function gmailConnectionPath(connectionId, resource) {
  return `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}/${resource}`
}

export async function getGmailMonitoring(connectionId) {
  const payload = await apiRequest(gmailConnectionPath(connectionId, 'monitoring'))
  return payload.data.monitoring
}

// Approval is bound to the exact settings the parent reviewed (revision and policy version).
export async function enableGmailMonitoring(connectionId, { revision, policyVersion }) {
  const payload = await apiRequest(gmailConnectionPath(connectionId, 'monitoring'), {
    method: 'PUT',
    body: jsonBody({ enabled: true, monitoringApproved: true, revision, policyVersion }),
  })
  return payload.data.monitoring
}

export async function disableGmailMonitoring(connectionId) {
  const payload = await apiRequest(gmailConnectionPath(connectionId, 'monitoring'), {
    method: 'PUT',
    body: jsonBody({ enabled: false }),
  })
  return payload.data.monitoring
}

export async function runGmailSync(connectionId) {
  const payload = await apiRequest(gmailConnectionPath(connectionId, 'sync'), {
    method: 'POST',
  })
  return payload.data.sync
}

export async function getGmailSyncStatus(connectionId) {
  const payload = await apiRequest(gmailConnectionPath(connectionId, 'sync-status'))
  return payload.data.sync
}

export function disconnectGmail(connectionId) {
  return apiRequest(
    `/api/integrations/gmail/connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE' },
  )
}
