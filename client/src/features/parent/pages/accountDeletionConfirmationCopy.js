export function getAccountDeletionConfirmationCopy(scope) {
  if (scope === 'household') {
    return {
      title: 'Delete your account and family?',
      description:
        'Your ParentsOS account, your family and everyone you added to it will be deleted right away. This can’t be undone.',
    }
  }

  return {
    title: 'Delete your account?',
    description:
      'Your ParentsOS account and your information in it will be deleted right away. This can’t be undone.',
  }
}
