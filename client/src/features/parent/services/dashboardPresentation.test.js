import { describe, expect, it } from 'vitest'
import { getDashboardPresentation, getMemberInitials } from './dashboardPresentation'

const dashboard = {
  account: { displayName: 'Alex Parent' },
  household: {
    id: 'household-1',
    name: 'The Parent family',
    role: 'owner',
    familyMemberCount: 2,
    coParent: {
      membershipStatus: 'accepted',
      latestInvitation: { status: 'accepted', expiresAt: '2026-07-14T12:00:00.000Z' },
    },
  },
  gmail: { connectedAccountCount: 1, reconnectRequiredCount: 0, selectedSenderCount: 3 },
  calendar: { connectedAccountCount: 1, reconnectRequiredCount: 0, selectedCalendarCount: 2 },
  summaryPreferences: { enabled: true, frequency: 'weekly', deliveryTime: '18:00', timeZone: 'America/Toronto', configured: true },
  setup: {
    complete: false,
    steps: [
      { status: 'complete', required: true },
      { status: 'incomplete', required: true },
      { status: 'incomplete', required: false },
    ],
  },
}

describe('dashboard presentation data', () => {
  it('builds summary stats, a household roster, and live account activity without changing API data', () => {
    const view = getDashboardPresentation(dashboard, { firstName: 'Alex' }, new Date('2026-06-11T09:00:00'))

    expect(view).toMatchObject({
      greeting: 'Good morning',
      displayName: 'Alex',
      householdName: 'The Parent family',
      familyMemberCount: 2,
      connectedAccountCount: 2,
      completeSteps: 1,
      totalSteps: 3,
      setupPercent: 33,
      requiredCompleteSteps: 1,
      requiredTotalSteps: 2,
      requiredSetupComplete: false,
      requiredSetupPercent: 50,
    })
    expect(view.householdMembers).toEqual([
      { name: 'Alex Parent', role: 'Owner', status: 'Active', currentAccount: true },
      { name: 'Co-parent', role: 'Co-parent', status: 'Active', currentAccount: false },
    ])
    expect(view.activityItems.map((item) => item.title)).toEqual([
      'Co-parent invitation', 'Google Calendar', 'Gmail', 'Summary preferences',
    ])
    expect(view.activityItems[1].detail).toContain('2 calendars selected')
  })

  it('handles a user without a household and computes a useful setup empty state', () => {
    const view = getDashboardPresentation({
      account: { displayName: 'Jamie User' },
      household: { id: null, familyMemberCount: 0 },
      gmail: { connectedAccountCount: 0, reconnectRequiredCount: 0, selectedSenderCount: 0 },
      calendar: { connectedAccountCount: 0, reconnectRequiredCount: 0, selectedCalendarCount: 0 },
      summaryPreferences: { enabled: false, frequency: 'weekly', deliveryTime: '18:00', timeZone: 'UTC', configured: false },
      setup: { complete: false, steps: [] },
    }, null, new Date('2026-06-11T19:00:00'))

    expect(view.greeting).toBe('Good evening')
    expect(view.displayName).toBe('Jamie')
    expect(view.householdMembers).toEqual([])
    expect(view.setupPercent).toBe(0)
    expect(view.requiredSetupComplete).toBe(false)
    expect(getMemberInitials('Jamie Morgan')).toBe('JM')
    expect(getMemberInitials('')).toBe('—')
  })

  it('marks required setup complete while optional steps remain', () => {
    const view = getDashboardPresentation({
      ...dashboard,
      setup: {
        complete: true,
        steps: [
          { status: 'complete', required: true },
          { status: 'complete', required: true },
          { status: 'not_started', required: false },
        ],
      },
    }, null, new Date('2026-06-11T12:00:00'))

    expect(view.requiredSetupComplete).toBe(true)
    expect(view.requiredCompleteSteps).toBe(2)
    expect(view.requiredTotalSteps).toBe(2)
    expect(view.completeSteps).toBe(2)
    expect(view.totalSteps).toBe(3)
  })
})
