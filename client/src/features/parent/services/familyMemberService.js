import { apiRequest, jsonBody } from '../../../services/apiClient'

export async function listFamilyMembers() {
  const payload = await apiRequest('/api/family-members')
  return payload.data.familyMembers
}

export async function getFamilyMember(id) {
  const payload = await apiRequest(`/api/family-members/${encodeURIComponent(id)}`)
  return payload.data.familyMember
}

export async function createFamilyMember(input) {
  const payload = await apiRequest('/api/family-members', {
    method: 'POST',
    body: jsonBody(input),
  })
  return payload.data.familyMember
}

export async function updateFamilyMember(id, input) {
  const payload = await apiRequest(`/api/family-members/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: jsonBody(input),
  })
  return payload.data.familyMember
}

export function deleteFamilyMember(id) {
  return apiRequest(`/api/family-members/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
