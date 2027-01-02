export function getPendingInvitations(invitations = []) {
  return invitations.filter((invitation) => invitation.status === 'pending')
}

export function getVisibleInvitationHistory(invitations = [], clearedIds = new Set()) {
  return invitations.filter(
    (invitation) => invitation.status === 'pending' || !clearedIds.has(invitation.id),
  )
}

export function isPendingInvitationForRemovedCoParent(invitation, coParent) {
  if (
    invitation.status !== 'pending' ||
    coParent?.status !== 'removed' ||
    !coParent.user?.email ||
    !coParent.removedAt
  ) {
    return false
  }
  if (
    invitation.email.trim().toLowerCase() !== coParent.user.email.trim().toLowerCase()
  ) {
    return false
  }
  const createdAt = new Date(invitation.createdAt).getTime()
  const removedAt = new Date(coParent.removedAt).getTime()
  return (
    Number.isFinite(createdAt) && Number.isFinite(removedAt) && createdAt <= removedAt
  )
}
