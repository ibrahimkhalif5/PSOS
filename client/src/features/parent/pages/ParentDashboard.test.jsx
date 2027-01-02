import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { DashboardWelcome } from './ParentDashboard'
import { AddWhenReady, FamilyPeople, NeedsAttention, WeekAhead, YourSetup } from '../components/FamilyDashboard'
import { getHomeAttention } from '../services/dashboardSetup'
import { AccessLostNotice } from '../components/AccessLostNotice'
import { getAccessLostNotices } from '../services/accessLost'
import { SetupFinished, SetupGuide } from '../components/SetupGuide'

function render(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

const emptyDashboard = { gmail: { connectedAccountCount: 0 }, calendar: { connectedAccountCount: 0 }, summaryPreferences: { configured: false } }

describe('ParentsOS dashboard presentation', () => {
  it('shows a clear way to reconnect only when Google access is lost', () => {
    const show = (gmail) => render(createElement(AccessLostNotice, { notices: getAccessLostNotices({ gmail }) }))
    expect(show({ connectedAccountCount: 1, reconnectRequiredCount: 0 })).toBe('')
    const markup = show({ connectedAccountCount: 0, reconnectRequiredCount: 1 })
    expect(markup).toContain('role="alert"')
    expect(markup).toContain('We’ve lost access to your Gmail')
    expect(markup).toContain('href="/parent/accounts"')
    expect(markup).toContain('aria-label="Reconnect Gmail"')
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
    expect(markup).toContain('Nothing needs you right now. Here’s what’s happening in <strong>Khalif Family</strong>.')
  })

  it('shows the setup welcome in Lynnette’s words', () => {
    const markup = render(createElement(DashboardWelcome, { isSetup: true, presentation: { greeting: 'Good morning', displayName: 'Alex' } }))
    expect(markup).toContain('ACCOUNT SETUP')
    expect(markup).toContain('Good morning, Alex! Let’s get your family space set up. It only takes a few minutes.')
    expect(markup).toContain('Only include as much detail as you want.')
  })

  const showGuide = (change = {}, skipped = []) => render(createElement(SetupGuide, {
    dashboard: { ...emptyDashboard, ...change }, skipped, onSkippedChange: () => {}, onRefresh: () => {}, onFinished: () => {},
  }))

  it('opens one setup step at a time', () => {
    const first = showGuide()
    expect(first).toContain('Step 1 of 4 · About 3 minutes.')
    expect(first).toContain('What’s your family called?')
    expect(first).toContain('Invite your co-parent')
    expect(first).toContain('Yes, invite them')
    expect(first).toContain('How many people are in your family, including you?')
    expect(first).not.toContain('Connect Gmail')

    const second = showGuide({ household: { id: 'household-1' } })
    expect(second).toContain('Step 2 of 4')
    expect(second).toContain('aria-label="Edit: Your household"')
    expect(second).toContain('Connect Gmail')
    expect(second).toContain('Connect Outlook')
    expect(second).not.toContain('How many people')
  })

  it('keeps skipped steps easy to come back to', () => {
    const markup = showGuide({ household: { id: 'household-1' } }, ['email', 'calendar'])
    expect(markup).toContain('Step 4 of 4 · About 1 minute.')
    expect(markup).toContain('aria-label="Add: Connect your email"')
    expect(markup).toContain('When would you like your family summary?')
    expect(markup).toContain('Finish setup')
  })

  it('confirms when the first summary arrives', () => {
    const markup = render(createElement(SetupFinished, { preferences: { frequency: 'weekly', weeklyDay: 'monday', deliveryTime: '08:00' }, onClose: () => {} }))
    expect(markup).toContain('You’re all set!')
    expect(markup).toContain('<b>Monday at 8:00 AM</b>')
    expect(markup).toContain('href="/parent/sources"')
  })

  it('shows only real items that need attention', () => {
    const quiet = render(createElement(NeedsAttention, { attention: getHomeAttention(emptyDashboard) }))
    expect(quiet).toContain('Nothing to do right now')
    const busy = render(createElement(NeedsAttention, { attention: getHomeAttention({ ...emptyDashboard, gmail: { connectedAccountCount: 1, sourceSelectionStatus: 'incomplete' } }) }))
    expect(busy).toContain('Choose whose emails to check')
    expect(busy).toContain('href="/parent/accounts"')
    expect(busy).not.toContain('Nothing to do')
  })

  it('counts a lost account and events at the same time', () => {
    const start = new Date(Date.now() + 86400000)
    const end = new Date(start.getTime() + 60000)
    const event = (id) => ({
      id, summary: id, connectionId: 'c', calendarId: 'p',
      start: { dateTime: start.toISOString() }, end: { dateTime: end.toISOString() },
    })
    const dashboard = { ...emptyDashboard, calendar: { connectedAccountCount: 1 }, gmail: { reconnectRequiredCount: 1 } }
    const attention = getHomeAttention(dashboard, { status: 'events', events: [event('Soccer'), event('Dentist')] })
    expect(attention.count).toBe(2)
    expect(render(createElement(NeedsAttention, { attention }))).toContain('are at the same time')
  })

  it('never says nothing is wrong when the calendar was not checked', () => {
    const dashboard = { ...emptyDashboard, calendar: { connectedAccountCount: 1 } }
    for (const status of ['loading', 'error']) {
      const attention = getHomeAttention(dashboard, { status, events: [] })
      expect(attention.checking || attention.failed).toBe(true)
      expect(render(createElement(NeedsAttention, { attention }))).not.toContain('Nothing to do')
    }
    const presentation = { greeting: 'Hello', displayName: 'Alex', householdName: 'Demo' }
    const markup = render(createElement(DashboardWelcome, { presentation, isChecked: false }))
    expect(markup).not.toContain('Nothing needs you')
  })

  it('sums up the finished setup in plain lines', () => {
    const markup = render(createElement(YourSetup, { dashboard: {
      household: { id: 'household-1', name: 'Demo Family' },
      gmail: { connectedAccountCount: 1 }, calendar: { connectedAccountCount: 1 },
      summaryPreferences: { configured: true, frequency: 'daily', deliveryTime: '08:00' },
    } }))
    expect(markup).toContain('Household: <b>Demo Family</b>')
    expect(markup).toContain('Connected: <b>Gmail, Google Calendar</b>')
    expect(markup).toContain('Summaries: <b>Daily at 8:00 AM</b>')
    expect(markup.match(/>Edit</g)).toHaveLength(3)
  })

  it('offers what is not connected yet, and nothing once all is connected', () => {
    expect(render(createElement(AddWhenReady, { dashboard: { ...emptyDashboard, household: { id: 'h' } } }))).toContain('Connect Google Calendar')
    expect(render(createElement(AddWhenReady, { dashboard: { household: { id: 'h' }, gmail: { connectedAccountCount: 1 }, calendar: { connectedAccountCount: 1 } } }))).toBe('')
  })

  it('shows the week and links each event to the calendar', () => {
    const start = new Date()
    const markup = render(createElement(WeekAhead, { calendar: { status: 'events', events: [{
      id: 'event-1', summary: 'School meeting', connectionId: 'c', calendarId: 'p',
      start: { dateTime: start.toISOString() }, end: { dateTime: new Date(start.getTime() + 60000).toISOString() },
    }] } }))
    expect(markup).toContain('School meeting')
    expect(markup).toContain('href="/parent/calendar"')
    expect(markup.match(/<time /g)).toHaveLength(7)
  })

  it('offers the invitation in the family card only when nobody has joined', () => {
    const people = [{ id: 'you', name: 'Sam', detail: 'You' }]
    expect(render(createElement(FamilyPeople, { people, canInvite: true }))).toContain('Invite')
    expect(render(createElement(FamilyPeople, { people, canInvite: false }))).not.toContain('Invite')
  })
})
