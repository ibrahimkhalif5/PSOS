import { apiRequest, apiUrl, jsonBody } from '../../../services/apiClient'

export function getCalendarAuthorizationUrl() {
  // Navigate a browser popup to the backend; Google returns to the backend callback.
  return apiUrl('/api/integrations/calendar/authorize')
}

export async function listCalendarConnections() {
  const payload = await apiRequest('/api/integrations/calendar/connections')
  return payload.data.connections
}

export async function listAvailableCalendars(connectionId) {
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/calendars`,
  )
  return payload.data.calendars
}

export async function getSelectedCalendarIds(connectionId) {
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/selected-calendars`,
  )
  return payload.data.calendarIds
}

export async function saveSelectedCalendarIds(connectionId, calendarIds) {
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/selected-calendars`,
    { method: 'PUT', body: jsonBody({ calendarIds }) },
  )
  return payload.data.calendarIds
}

export async function getCalendarEvents(connectionId, calendarId, maxResults = 10) {
  const query = new URLSearchParams({ calendarId, maxResults: String(maxResults) })
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/events?${query}`,
  )
  return payload.data.events
}

export function disconnectCalendar(connectionId) {
  return apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE' },
  )
}
