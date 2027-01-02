import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { CalendarSetup } from '../components/CalendarSetup'
import { SetupSteps } from '../components/SetupSteps'
import { CheckingSwitch, TurnOnChecking } from '../components/GmailMonitoringPanel'
import { ConnectNotice, ConnectStart, GoogleWaiting, ReconnectPanel } from '../components/ConnectPanels'
import { ConnectDetails } from '../components/ConnectDetails'
import { calendarSteps, connectionDetails, gmailSteps } from '../services/connectionSetup'

const render = (component, props) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(component, props)))

describe('guided connection setup', () => {
  it('shows one current step and says what is done', () => {
    const markup = render(SetupSteps, { labels: gmailSteps, currentIndex: 1, label: 'Gmail setup' })
    expect(markup.match(/aria-current="step"/g)).toHaveLength(1)
    expect(markup).toContain('Connect Gmail<span class="visually-hidden">, done')
    expect(markup).toContain('Choose senders<span class="visually-hidden">, current step')
  })

  it('asks for calendars until some are saved', () => {
    const connection = { id: 'c1', email: 'a@b.ca', selectedCalendarIds: [] }
    const waiting = render(CalendarSetup, { connection })
    expect(waiting).toContain('Pick up where you left off')
    expect(waiting).toContain('Continue setup')
    expect(waiting).not.toContain('Calendars you chose')
    const ready = render(CalendarSetup, { connection: { ...connection, selectedCalendarIds: ['primary'] } })
    expect(ready).toContain('Calendars you chose')
    expect(ready).toContain('1 chosen')
    expect(ready).toContain('Not allowed yet')
    expect(ready).not.toContain('Continue setup')
    expect(calendarSteps).toHaveLength(2)
  })

  it('marks the first step in red when Google access is lost', () => {
    const connection = { id: 'c1', email: 'a@b.ca', selectedCalendarIds: ['x', 'y'] }
    const markup = render(ReconnectPanel, { provider: 'calendar', connection })
    expect(markup).toContain('Connect calendar<span class="visually-hidden">, needs attention')
    expect(markup).toContain('2 chosen')
    expect(markup).toContain('Your chosen calendars are saved.')
    expect(markup).not.toContain('aria-current')
  })

  it('starts, waits and offers another try in the same place', () => {
    expect(render(ConnectStart, { provider: 'gmail' })).toContain('Start here')
    const waiting = createElement(GoogleWaiting, { windowClosed: false })
    const markup = render(ConnectStart, { provider: 'gmail', waiting })
    expect(markup).toContain('Show Google window')
    expect(markup).not.toContain('Never miss a school email')
    const notice = render(ConnectNotice, { notice: { text: 'Cancelled', canRetry: true } })
    expect(notice).toContain('Try again')
    expect(notice).toContain('Not now')
  })

  it('asks for a yes before checking, and never offers to fetch emails', () => {
    const scope = { senderEmails: ['a@b.ca'], labelIds: [] }
    const form = render(TurnOnChecking, { connectionId: 'g1', monitoring: { enabled: false, scope } })
    expect(form).toContain('By checking this box, you agree')
    expect(form).toContain('required=""')
    expect(form).toContain('Finish later')
    const on = render(CheckingSwitch, { connectionId: 'g1', monitoring: { enabled: true, scope } })
    expect(on).toContain('aria-checked="true"')
    expect(on).not.toMatch(/Check now|Sources/)
  })

  it('tells a co-parent why checking cannot be turned on', () => {
    const scope = { senderEmails: ['a@b.ca'], labelIds: [] }
    const props = { connectionId: 'g1', monitoring: { enabled: false, scope }, checkingLimit: 'Only the owner' }
    expect(render(CheckingSwitch, props)).toMatch(/Only the owner[\s\S]*disabled/)
    expect(render(TurnOnChecking, props)).toContain('Only the owner')
  })

  it('explains the connection and its privacy in plain words', () => {
    const gmail = render(ConnectDetails, { details: connectionDetails.gmail })
    expect(gmail).toContain('Your privacy matters')
    expect(gmail).toContain('You can disconnect Gmail at any time.')
    expect(JSON.stringify(connectionDetails)).not.toMatch(/encrypt|access key|token/i)
  })

  it('does not promise that calendar events are never deleted', () => {
    expect(JSON.stringify(connectionDetails)).not.toMatch(/never.{0,40}delete/i)
  })
})
