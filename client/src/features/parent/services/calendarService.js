import { apiRequest, apiUrl, jsonBody } from '../../../services/apiClient'

export function getCalendarAuthorizationUrl() {
  // Navigate a browser popup to the backend; Google returns to the backend callback.
  return apiUrl('/api/integrations/calendar/authorize')
}

export function getCalendarWriteAuthorizationUrl(connectionId) {
  return apiUrl(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/authorize-write`,
  )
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

export async function getCalendarEvents(connectionId, calendarId, options = {}) {
  const { maxResults = 100, pageToken, timeMin, timeMax } = options
  const query = new URLSearchParams({ calendarId, maxResults: String(maxResults) })
  if (pageToken) query.set('pageToken', pageToken)
  if (timeMin) query.set('timeMin', timeMin)
  if (timeMax) query.set('timeMax', timeMax)
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/events?${query}`,
  )
  return payload.data
}

export async function createCalendarEvent(connectionId, event) {
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/events`,
    { method: 'POST', body: jsonBody(event) },
  )
  return payload.data.event
}

export async function updateCalendarEvent(connectionId, eventId, event) {
  const payload = await apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/events/${encodeURIComponent(eventId)}`,
    { method: 'PATCH', body: jsonBody(event) },
  )
  return payload.data.event
}

export function deleteCalendarEvent(connectionId, eventId, calendarId) {
  const query = new URLSearchParams({ calendarId })
  return apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}/events/${encodeURIComponent(eventId)}?${query}`,
    { method: 'DELETE' },
  )
}

export function disconnectCalendar(connectionId) {
  return apiRequest(
    `/api/integrations/calendar/connections/${encodeURIComponent(connectionId)}`,
    { method: 'DELETE' },
  )
}
