import { describe, expect, it, vi } from 'vitest'
import { createFamilyMemberTransferAction, familyMemberTransferOption } from './familyMemberRemovalCopy'

describe('family member removal transfer option', () => {
  it('offers only a coming-soon notice and does not perform a transfer', () => {
    const showNotice = vi.fn()
    const action = createFamilyMemberTransferAction(showNotice)

    expect(action.label).toBe('Transfer information to another co-parent')
    expect(action.badge).toBe('Coming soon')
    expect(familyMemberTransferOption.message).toBe(
      "We're working on this feature. You'll be able to transfer eligible family information to another co-parent in a future update.",
    )
    action.onSelect()
    expect(showNotice).toHaveBeenCalledWith(
      "We're working on this feature. You'll be able to transfer eligible family information to another co-parent in a future update.",
    )
  })
})
