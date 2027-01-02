export function getParentReturnPath(from) {
  if (
    from?.pathname !== '/accept-invitation' &&
    from?.pathname !== '/parent' &&
    !from?.pathname?.startsWith('/parent/')
  ) {
    return '/parent/dashboard'
  }
  return `${from.pathname}${from.search || ''}${from.hash || ''}`
}

export function getPostLoginNavigation(from, resumeAccountDeletion, authenticatedAt) {
  const to = getParentReturnPath(from)
  return {
    to,
    replace: true,
    ...(resumeAccountDeletion
      ? {
          state: {
            resumeAccountDeletion,
            ...(Number.isSafeInteger(authenticatedAt)
              ? { recentAuthenticationAt: authenticatedAt }
              : {}),
          },
        }
      : {}),
  }
}

export function getRegistrationVerificationNavigation(email, from) {
  return {
    to: `/verify-email?registered=1&email=${encodeURIComponent(email.trim())}`,
    state: { from },
  }
}
