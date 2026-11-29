const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:4000' : '')
).replace(/\/$/, '')

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`
}

export async function apiRequest(path, options = {}) {
  let response
  try {
    response = await fetch(apiUrl(path), {
      ...options,
      credentials: 'include',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('ParentSOS could not reach the backend. Please try again later.')
  }

  const payload = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) {
    const apiError = payload.error
    const error = new Error(
      (typeof apiError === 'object' && apiError?.message) ||
      (typeof apiError === 'string' && apiError) ||
      payload.message ||
      'The request could not be completed. Please try again.',
    )
    error.status = response.status
    error.code = typeof apiError === 'object' ? apiError?.code : undefined
    error.details = typeof apiError === 'object' ? apiError?.details : undefined
    throw error
  }
  return payload
}

export function jsonBody(value) {
  return JSON.stringify(value)
}
