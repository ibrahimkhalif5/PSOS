import { describe, expect, it } from 'vitest'
import { describeFirstSummary, formatTime, getCoParentState, getFollowUpQuestions, getSetupState } from './dashboardSetup'

describe('dashboard setup steps', () => {
  it('moves to the first step that is neither done nor skipped', () => {
    expect(getSetupState({}).current).toBe('household')
    expect(getSetupState({ household: { id: 'h' } }, ['email']).current).toBe('calendar')
  })

  it('does not restart setup when an account is disconnected later', () => {
    expect(getSetupState({ household: { id: 'h' }, summaryPreferences: { configured: true } }).finished).toBe(true)
  })

  it('does not say a co-parent joined after they left or were removed', () => {
    const state = (membershipStatus, status) => getCoParentState({ coParent: { membershipStatus, latestInvitation: status ? { status } : null } })
    expect(state('removed', 'accepted')).toBe('none')
    expect(state('not_joined', 'accepted')).toBe('none')
    expect(state('removed', 'pending')).toBe('invited')
    expect(state('accepted', 'accepted')).toBe('joined')
    expect(getCoParentState(null)).toBe('none')
  })

  it('shows times the way people read them', () => {
    expect(['00:05', '08:00', '12:30', '17:15'].map(formatTime)).toEqual(['12:05 AM', '8:00 AM', '12:30 PM', '5:15 PM'])
    expect(describeFirstSummary({ frequency: 'daily', deliveryTime: '08:00' })).toBe('tomorrow at 8:00 AM')
  })

  it('asks at most two follow-up questions, and none without a reason', () => {
    expect(getFollowUpQuestions('')).toEqual([])
    expect(getFollowUpQuestions('My stepson is here every other week, plays soccer, and I help my mom')).toHaveLength(2)
  })
})
