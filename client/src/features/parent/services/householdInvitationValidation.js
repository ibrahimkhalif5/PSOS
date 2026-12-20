export const SELF_INVITATION_MESSAGE =
  "You cannot invite yourself. Please enter another parent's email address."

export function normalizeInvitationEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : ''
}

export async function createHouseholdInvitationUnlessSelf(
  email,
  authenticatedEmail,
  createInvitation,
) {
  const normalizedEmail = normalizeInvitationEmail(email)
  const normalizedAccountEmail = normalizeInvitationEmail(authenticatedEmail)
  if (normalizedEmail && normalizedEmail === normalizedAccountEmail) {
    return { status: 'self-invitation', message: SELF_INVITATION_MESSAGE }
  }

  const invitation = await createInvitation(normalizedEmail)
  return { status: 'created', invitation }
}
