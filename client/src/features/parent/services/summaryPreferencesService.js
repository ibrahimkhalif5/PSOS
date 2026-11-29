import { apiRequest, jsonBody } from '../../../services/apiClient'

export async function getSummaryPreferences() {
  const payload = await apiRequest('/api/summary-preferences/me')
  return payload.data
}

export async function saveSummaryPreferences(preferences) {
  const payload = await apiRequest('/api/summary-preferences/me', {
    method: 'PUT',
    body: jsonBody(preferences),
  })
  return payload.data
}
