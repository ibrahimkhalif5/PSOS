import { apiRequest, jsonBody } from '../../../services/apiClient'

export async function getMyHousehold() {
  const payload = await apiRequest('/api/households/me')
  return payload.data.household
}

export async function createHousehold(input) {
  const payload = await apiRequest('/api/households', {
    method: 'POST',
    body: jsonBody(input),
  })
  return payload.data.household
}
