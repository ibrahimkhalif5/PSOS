export function getAccountDeletionConfirmationCopy(scope) {
  if (scope === 'household') {
    return {
      title: 'Delete your account and household?',
      description: 'Your ParentsOS account, household, and associated family records will be deleted. Disconnect co-parent account before proceeding. The other parent\'s separate account will not be affected.'
    }
  }

  return {
    title: 'Delete your account?',
    description: 'Your personal ParentSOS account and associated personal records will be deleted. If you own a household, its family records will also be deleted after co-parent access is removed. If you are connected to a family as a co-parent, ask the household owner to remove your access in My Family settings before proceeding. Your deletion will not affect the other parent\'s separate ParentSOS account.'
  }
}
