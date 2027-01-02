import { apiRequest, jsonBody } from '../../../services/apiClient'

const verificationRequests = new Map()

export async function registerParent(input) {
  const payload = await apiRequest('/api/auth/register', {
    method: 'POST',
    body: jsonBody(input),
  })
  return payload.data.user
}

export async function loginAccount({ email, password }) {
  const payload = await apiRequest('/api/auth/login', {
    method: 'POST',
    body: jsonBody({ email, password }),
  })
  return payload.data.user
}

export async function getAuthenticatedAccount() {
  const payload = await apiRequest('/api/auth/me')
  return payload.data.user
}

export function logoutParent() {
  return apiRequest('/api/auth/logout', { method: 'POST' })
}

export function verifyEmail(token) {
  if (verificationRequests.has(token)) return verificationRequests.get(token)
  const request = apiRequest('/api/auth/verify-email', {
    method: 'POST',
    body: jsonBody({ token }),
  })
  verificationRequests.set(token, request)
  request.then(
    () => verificationRequests.delete(token),
    () => verificationRequests.delete(token),
  )
  return request
}

export function resendVerificationEmail(email) {
  return apiRequest('/api/auth/resend-verification', {
    method: 'POST',
    body: jsonBody({ email }),
  })
}

export async function signInWithGoogle({
  credential,
  ageConfirmed,
  acceptTermsOfService,
  acceptPrivacyPolicy,
}) {
  const payload = await apiRequest('/api/auth/google', {
    method: 'POST',
    body: jsonBody({
      credential,
      ...(ageConfirmed !== undefined ? { ageConfirmed } : {}),
      ...(acceptTermsOfService !== undefined ? { acceptTermsOfService } : {}),
      ...(acceptPrivacyPolicy !== undefined ? { acceptPrivacyPolicy } : {}),
    }),
  })
  return payload.data
}

export function requestPasswordReset(email) {
  return apiRequest('/api/auth/forgot-password', {
    method: 'POST',
    body: jsonBody({ email }),
  })
}

export function completePasswordReset(token, newPassword) {
  return apiRequest('/api/auth/reset-password', {
    method: 'POST',
    body: jsonBody({ token, newPassword }),
  })
}

export async function updateAccountProfile(input) {
  const payload = await apiRequest('/api/auth/me', {
    method: 'PATCH',
    body: jsonBody(input),
  })
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('parentsos:account-updated', { detail: payload.data.user }),
    )
  }
  return payload.data.user
}

export function requestAccountDeletion(input) {
  return apiRequest('/api/auth/account-deletion', {
    method: 'POST',
    body: jsonBody(input),
  })
}
