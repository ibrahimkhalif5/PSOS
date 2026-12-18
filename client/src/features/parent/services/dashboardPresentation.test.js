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
  setup: { steps: [{ status: 'complete' }, { status: 'incomplete' }] },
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
      totalSteps: 2,
      setupPercent: 50,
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
      setup: { steps: [] },
    }, null, new Date('2026-06-11T19:00:00'))

    expect(view.greeting).toBe('Good evening')
    expect(view.displayName).toBe('Jamie')
    expect(view.householdMembers).toEqual([])
    expect(view.setupPercent).toBe(0)
    expect(getMemberInitials('Jamie Morgan')).toBe('JM')
    expect(getMemberInitials('')).toBe('—')
  })
})
