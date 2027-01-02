export function resolveApiBaseUrl(configuredBaseUrl, isDevelopment, sameOriginFallback) {
  const configured = configuredBaseUrl?.trim() || sameOriginFallback
  if (!configured) {
    if (isDevelopment) return 'http://localhost:4000'
    throw new Error('VITE_API_BASE_URL must be configured for production.')
  }

  let url
  try {
    url = new URL(configured)
  } catch {
    throw new Error('VITE_API_BASE_URL must be a valid backend origin.')
  }

  const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const isAllowedProtocol =
    url.protocol === 'https:' || (isDevelopment && localHost && url.protocol === 'http:')

  if (
    !isAllowedProtocol ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    (!isDevelopment && localHost)
  ) {
    throw new Error(
      'VITE_API_BASE_URL must be a safe HTTPS backend origin in production.',
    )
  }

  return url.origin
}

export function apiUrl(path) {
  const apiBaseUrl = resolveApiBaseUrl(
    import.meta.env.VITE_API_BASE_URL,
    import.meta.env.DEV,
    !import.meta.env.DEV && typeof window !== 'undefined'
      ? window.location.origin
      : undefined,
  )
  return `${apiBaseUrl}${path}`
}

async function sendRequest(path, options) {
  const url = apiUrl(path)
  // The browser must set the multipart boundary itself for file uploads.
  const isJsonBody =
    options.body && !(typeof FormData !== 'undefined' && options.body instanceof FormData)
  let response
  try {
    response = await fetch(url, {
      ...options,
      credentials: 'include',
      headers: {
        ...(isJsonBody ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch (reason) {
    if (reason?.name === 'AbortError') throw reason
    throw new Error('We couldn’t connect to ParentsOS. Please try again later.', {
      cause: reason,
    })
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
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
    if (
      response.status === 401 &&
      error.code === 'UNAUTHENTICATED' &&
      typeof window !== 'undefined'
    ) {
      window.dispatchEvent(new CustomEvent('parentsos:session-expired'))
    }
    throw error
  }
  return response
}

export async function apiRequest(path, options = {}) {
  const response = await sendRequest(path, options)
  return response.status === 204 ? {} : response.json().catch(() => ({}))
}

export async function apiDownload(path, options = {}) {
  const response = await sendRequest(path, options)
  return response.blob()
}

export function jsonBody(value) {
  return JSON.stringify(value)
}
