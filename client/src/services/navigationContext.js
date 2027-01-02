const fallbackLocation = { pathname: '/' }

function hasControlCharacters(value) {
  return [...value].some((character) => {
    const code = character.charCodeAt(0)
    return code <= 0x1f || code === 0x7f
  })
}

export function getSafeInternalLocation(candidate, fallback = fallbackLocation) {
  const normalize = (value) => {
    const rawPath = typeof value === 'string' ? value : value?.pathname
    if (
      typeof rawPath !== 'string' ||
      !rawPath.startsWith('/') ||
      rawPath.startsWith('//') ||
      rawPath.includes('\\') ||
      hasControlCharacters(rawPath)
    )
      return null

    const search =
      typeof value === 'object' && typeof value.search === 'string' ? value.search : ''
    const hash =
      typeof value === 'object' && typeof value.hash === 'string' ? value.hash : ''
    if ((search && !search.startsWith('?')) || (hash && !hash.startsWith('#')))
      return null
    if (hasControlCharacters(search + hash)) return null

    try {
      const base = 'https://parentsos.internal'
      const parsed = new URL(`${rawPath}${search}${hash}`, base)
      if (parsed.origin !== base) return null
      return { pathname: parsed.pathname, search: parsed.search, hash: parsed.hash }
    } catch {
      return null
    }
  }

  return normalize(candidate) || normalize(fallback) || fallbackLocation
}

export function getReturnNavigationState(location, returnState = location?.state) {
  const returnTo = getSafeInternalLocation(location)
  return {
    returnTo,
    ...(returnState !== undefined ? { returnState } : {}),
  }
}

export function getContextualBackLabel(location, fallback = '/') {
  const { pathname } = getSafeInternalLocation(location, fallback)
  const knownLabels = {
    '/': 'Home',
    '/about': 'About Us',
    '/questions': 'Questions',
    '/register': 'Registration',
    '/login': 'Sign In',
    '/forgot-password': 'Sign In',
    '/reset-password': 'Sign In',
    '/parent': 'Home',
    '/parent/dashboard': 'Home',
    '/parent/calendar': 'My Calendar',
    '/parent/actions': 'Action Centre',
    '/parent/family': 'My Family',
    '/parent/accounts': 'Connected Accounts',
    '/parent/sources': 'Sources',
    '/parent/ai-analysis': 'AI Analysis',
    '/parent/preferences': 'Preferences',
    '/parent/settings': 'Account Settings',
  }
  const label =
    knownLabels[pathname] || (pathname.startsWith('/parent/') ? 'Dashboard' : 'Home')
  return `Back to ${label}`
}
