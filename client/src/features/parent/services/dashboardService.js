import { apiRequest } from '../../../services/apiClient'

export async function getDashboardData() {
  const payload = await apiRequest('/api/dashboard/me')
  return payload.data
}
