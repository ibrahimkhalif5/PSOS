import { describe, expect, it, vi } from 'vitest'
import {
  createHouseholdInvitationUnlessSelf,
  normalizeInvitationEmail,
  SELF_INVITATION_MESSAGE,
} from './householdInvitationValidation'

describe('household invitation self-validation', () => {
  it.each([
    ['same email', 'maya@example.test', 'maya@example.test'],
    ['different capitalization', 'MAYA@EXAMPLE.TEST', 'maya@example.test'],
    ['surrounding spaces and capitalization', '  Maya@Example.Test  ', ' MAYA@example.test '],
  ])('rejects self-invitation with %s', async (_label, enteredEmail, accountEmail) => {
    const createInvitation = vi.fn()

    await expect(createHouseholdInvitationUnlessSelf(
      enteredEmail,
      accountEmail,
      createInvitation,
    )).resolves.toEqual({
      status: 'self-invitation',
      message: SELF_INVITATION_MESSAGE,
    })
    expect(createInvitation).not.toHaveBeenCalled()
  })

  it('normalizes and allows an invitation to another parent', async () => {
    const invitation = { id: 'invite-1', email: 'alex@example.test' }
    const createInvitation = vi.fn().mockResolvedValue(invitation)

    await expect(createHouseholdInvitationUnlessSelf(
      '  Alex@Example.Test ',
      'maya@example.test',
      createInvitation,
    )).resolves.toEqual({ status: 'created', invitation })
    expect(createInvitation).toHaveBeenCalledWith('alex@example.test')
  })

  it('trims and lowercases email addresses consistently', () => {
    expect(normalizeInvitationEmail('  Maya@Example.Test ')).toBe('maya@example.test')
    expect(normalizeInvitationEmail(undefined)).toBe('')
  })
})
