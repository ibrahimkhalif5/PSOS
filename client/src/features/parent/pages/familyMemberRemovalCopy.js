export const familyMemberTransferOption = {
  label: 'Transfer information to another co-parent',
  badge: 'Coming soon',
  message:
    "We're working on this feature. You'll be able to transfer eligible family information to another co-parent in a future update.",
}

export function createFamilyMemberTransferAction(showNotice) {
  return {
    label: familyMemberTransferOption.label,
    badge: familyMemberTransferOption.badge,
    onSelect: () => showNotice(familyMemberTransferOption.message),
  }
}
