export function getInvitationTokenFromHash(hash = '') {
  if (!hash.startsWith('#')) return ''
  return new URLSearchParams(hash.slice(1)).get('token') || ''
}

export function getInvitationReturnLocation(location) {
  return {
    pathname: location.pathname || '/accept-invitation',
    search: location.search || '',
    hash: location.hash || '',
  }
}
