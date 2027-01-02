// What a person may delete depends on their place in the family. The server checks the same rules again.
export function getAccountDeletionSituation(household) {
  if (!household) return { kind: 'unknown', scope: null }
  if (!household.role) return { kind: 'no-family', scope: 'account' }
  if (household.role === 'coparent') return { kind: 'coparent', scope: null }
  if (household.role !== 'owner' || !household.coParent)
    return { kind: 'unknown', scope: null }
  return household.coParent.membershipStatus === 'accepted'
    ? { kind: 'shared-owner', scope: null }
    : { kind: 'owner', scope: 'household' }
}
