import { describe, expect, it } from 'vitest'
import { getPendingInvitations, getVisibleInvitationHistory, isPendingInvitationForRemovedCoParent } from './invitationPresentation'

const removedCoParent = {
  status: 'removed',
  user: { email: 'parent-a@example.test' },
  removedAt: '2026-12-01T12:00:00.000Z',
}

describe('household invitation presentation', () => {
  it('filters pending invitations individually without dropping history', () => {
    const invitations = [
      { id: 'one', status: 'pending' },
      { id: 'two', status: 'cancelled' },
      { id: 'three', status: 'expired' },
    ]

    expect(getPendingInvitations(invitations).map(({ id }) => id)).toEqual(['one'])
    expect(invitations).toHaveLength(3)
  })

  it('clears completed history only from the current view and never hides active invitations', () => {
    const invitations = [
      { id: 'pending', status: 'pending' },
      { id: 'cancelled', status: 'cancelled' },
      { id: 'expired', status: 'expired' },
    ]
    const visible = getVisibleInvitationHistory(invitations, new Set(['cancelled', 'expired']))

    expect(visible.map(({ id }) => id)).toEqual(['pending'])
    expect(invitations).toHaveLength(3)
  })

  it('flags a pending row for the removed parent only when it predates removal', () => {
    expect(isPendingInvitationForRemovedCoParent({
      status: 'pending',
      email: 'PARENT-A@example.test',
      createdAt: '2026-11-30T12:00:00.000Z',
    }, removedCoParent)).toBe(true)

    expect(isPendingInvitationForRemovedCoParent({
      status: 'pending',
      email: 'parent-a@example.test',
      createdAt: '2026-12-02T12:00:00.000Z',
    }, removedCoParent)).toBe(false)
  })

  it('does not flag other recipients or non-pending history entries', () => {
    expect(isPendingInvitationForRemovedCoParent({
      status: 'pending',
      email: 'parent-b@example.test',
      createdAt: '2026-11-30T12:00:00.000Z',
    }, removedCoParent)).toBe(false)
    expect(isPendingInvitationForRemovedCoParent({
      status: 'closed',
      email: 'parent-a@example.test',
      createdAt: '2026-11-30T12:00:00.000Z',
    }, removedCoParent)).toBe(false)
  })
})
