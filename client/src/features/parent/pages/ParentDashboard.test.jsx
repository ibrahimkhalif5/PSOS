import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import {
  DashboardActivityLink,
  DashboardConnectedAccountRow,
  DashboardHouseholdPanel,
  DashboardOpeningSections,
  DashboardStatGrid,
  DashboardWelcome,
} from './ParentDashboard'
import { FamilyInsightsEvent } from '../components/FamilyInsightsEvent'

function render(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

describe('ParentSOS dashboard presentation', () => {
  it('places the overview cards before Family Insights', () => {
    const markup = render(createElement(DashboardOpeningSections, {
      dashboard: { household: { id: 'household-1', familyMemberCount: 1 } },
      presentation: {
        familyMemberCount: 1,
        connectedAccountCount: 0,
        completeSteps: 1,
        totalSteps: 3,
        setupPercent: 33,
      },
      refreshKey: 0,
    }))

    expect(markup.indexOf('aria-label="Family space overview"'))
      .toBeLessThan(markup.indexOf('id="family-insights-title"'))
  })

  it('renders the live household, connected-account, and setup summaries', () => {
    const markup = render(createElement(DashboardStatGrid, {
      presentation: {
        familyMemberCount: 3,
        connectedAccountCount: 2,
        completeSteps: 4,
        totalSteps: 7,
        setupPercent: 57,
      },
    }))

    expect(markup).toContain('Family members')
    expect(markup).toContain('Connected accounts')
    expect(markup).toContain('4 of 7')
    expect(markup).toContain('57%')
    expect(markup).toContain('aria-label="57% setup progress; 4 of 7 setup steps complete"')
    expect(markup).toContain('57<small>%</small>')
    expect(markup).toContain('Your setup progress')
    expect(markup).not.toContain('>Setup complete<')
    expect(markup).not.toContain('>Setup complete<')
  })

  it('shows the household name in the dashboard welcome area', () => {
    const markup = render(createElement(DashboardWelcome, {
      presentation: {
        greeting: 'Good evening',
        displayName: 'Ibrahim',
        householdName: 'Khalif Family',
      },
    }))

    expect(markup).toContain('Good evening, Ibrahim!')
    expect(markup).toContain('Here’s what’s happening in <strong>Khalif Family</strong>.')
  })

  it('preserves household links and displays API-backed family member details', () => {
    const presentation = {
      householdName: 'The Parent family',
      familyMemberCount: 1,
      householdMembers: [{ name: 'Alex Parent', role: 'Owner', status: 'Active', currentAccount: true }],
    }
    const markup = render(createElement(DashboardHouseholdPanel, {
      householdId: 'household-1',
      presentation,
      familyMemberState: {
        householdId: 'household-1',
        familyMembers: [{ id: 'member-1', name: 'Sam Parent', relationship: 'child', school: 'North School' }],
        error: '',
      },
      onRetry: () => {},
    }))

    expect(markup).toContain('Household members')
    expect(markup).toContain('Alex Parent (You)')
    expect(markup).toContain('Sam Parent')
    expect(markup).toContain('North School')
    expect(markup).toContain('href="/parent/family"')
    expect(markup).toContain('href="/parent/settings"')
  })

  it('shows the pending invite recipient and expiry and links the co-parent row to household management', () => {
    const markup = render(createElement(DashboardHouseholdPanel, {
      householdId: 'household-1',
      presentation: {
        householdName: 'The Parent family',
        familyMemberCount: 0,
        householdMembers: [{ name: 'Co-parent', role: 'Co-parent', status: 'Pending', currentAccount: false }],
      },
      invitationDetails: { id: 'invite-1', email: 'coparent@example.test', status: 'pending', expiresAt: '2026-07-14T12:00:00.000Z' },
      familyMemberState: { householdId: 'household-1', familyMembers: [], error: '' },
      onRetry: () => {},
    }))

    expect(markup).toContain('coparent@example.test')
    expect(markup).toContain('Expires')
    expect(markup).toContain('href="/parent/family"')
  })

  it('only offers a labeled disconnect action for connected accounts', () => {
    const connectedMarkup = render(createElement(DashboardConnectedAccountRow, {
      provider: 'gmail',
      connection: { id: 'gmail-1', email: 'alex@example.test', status: 'connected' },
      onDisconnect: () => {},
    }))
    const reconnectMarkup = render(createElement(DashboardConnectedAccountRow, {
      provider: 'calendar',
      connection: { id: 'calendar-1', email: 'alex@example.test', status: 'reconnect_required' },
      onDisconnect: () => {},
    }))

    expect(connectedMarkup).toContain('aria-label="Disconnect Gmail account alex@example.test"')
    expect(connectedMarkup).toContain('href="/parent/accounts"')
    expect(reconnectMarkup).toContain('Reconnect required')
    expect(reconnectMarkup).not.toContain('Disconnect Google Calendar account')
  })

  it('links recent activity and upcoming events to existing pages and event details', () => {
    const invitationMarkup = render(createElement(DashboardActivityLink, {
      item: { id: 'invitation', icon: 'mail', title: 'Co-parent invitation', detail: 'Pending', status: 'Pending', tone: 'pending' },
    }))
    const event = {
      id: 'event-1', summary: 'School meeting', connectionId: 'connection-1', calendarId: 'primary',
      start: { dateTime: '2026-06-11T14:00:00Z' }, end: { dateTime: '2026-06-11T15:00:00Z' },
    }
    const eventMarkup = render(createElement(FamilyInsightsEvent, { event }))

    expect(invitationMarkup).toContain('href="/parent/family"')
    const preferenceMarkup = render(createElement(DashboardActivityLink, {
      item: { id: 'preferences', icon: 'preferences', title: 'Summary preferences', detail: 'Weekly', status: 'Saved', tone: 'connected' },
    }))
    expect(preferenceMarkup).toContain('href="/parent/preferences"')
    expect(render(createElement(DashboardActivityLink, {
      item: { id: 'calendar', icon: 'calendar', title: 'Google Calendar', detail: '1 connected', status: 'Connected', tone: 'connected' },
    }))).toContain('href="/parent/calendar"')
    expect(render(createElement(DashboardActivityLink, {
      item: { id: 'gmail', icon: 'mail', title: 'Gmail', detail: '1 connected', status: 'Connected', tone: 'connected' },
    }))).toContain('href="/parent/accounts"')
    expect(eventMarkup).toContain('href="/parent/calendar"')
    expect(eventMarkup).toContain('School meeting')
  })
})
