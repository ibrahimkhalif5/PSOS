import { apiRequest, jsonBody } from '../../../services/apiClient'

export async function createHouseholdInvitation(email) {
  const payload = await apiRequest('/api/households/invitations', {
    method: 'POST',
    body: jsonBody({ email }),
  })
  return payload.data.invitation
}

export async function getHouseholdInvitationStatus() {
  const payload = await apiRequest('/api/households/invitations')
  return payload.data
}

export async function acceptHouseholdInvitation(token) {
  const payload = await apiRequest('/api/household-invitations/accept', {
    method: 'POST',
    body: jsonBody({ token }),
  })
  return payload.data
}

export function cancelHouseholdInvitation(id) {
  return apiRequest(`/api/households/invitations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })
}

export function removeHouseholdCoParent() {
  return apiRequest('/api/households/co-parent', { method: 'DELETE' })
}
