export function resolvePasswordResetToken(searchParams, pathToken = '') {
  return searchParams.get('token') || pathToken || ''
}

export function isValidPasswordResetToken(token) {
  return /^[A-Za-z0-9_-]{43}$/.test(token)
}
