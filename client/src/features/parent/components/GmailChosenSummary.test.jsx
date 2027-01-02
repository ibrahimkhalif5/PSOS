import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GmailChosenSummary } from './GmailChosenSummary'

const render = (preferences, isOn = false) =>
  renderToStaticMarkup(
    <GmailChosenSummary
      connectionId="connection-1"
      preferences={preferences}
      isOn={isOn}
      onChange={() => {}}
      onStopWatching={() => {}}
    />,
  )

describe('GmailChosenSummary', () => {
  it('names every chosen sender and offers a way to change them', () => {
    const markup = render({
      senderEmails: ['school@example.test', 'coach@example.test'],
      labelIds: [],
    })
    expect(markup).toContain('school@example.test')
    expect(markup).toContain('coach@example.test')
    expect(markup).toContain('Change')
    expect(markup).not.toContain('Label')
    expect(markup).not.toContain('Left out')
  })

  it('shortens a long list and says how many there are', () => {
    const senderEmails = Array.from(
      { length: 7 },
      (_, index) => `sender${index + 1}@example.test`,
    )
    const markup = render({ senderEmails, labelIds: [] })
    expect(markup).toContain('sender5@example.test')
    expect(markup).not.toContain('sender6@example.test')
    expect(markup).toContain('Show all 7')
  })

  it('keeps blocked senders apart and never shows a raw label id', () => {
    const markup = render(
      {
        senderEmails: ['coach@example.test'],
        labelIds: ['Label_99'],
        blockedSenderEmails: ['ads@example.test'],
      },
      true,
    )
    expect(markup).toContain('Gmail label')
    expect(markup).not.toContain('Label_99')
    const [chosen, blocked] = markup.split('Left out</h4>')
    expect(chosen).not.toContain('ads@example.test')
    expect(blocked).toContain('ads@example.test')
    expect(blocked).not.toContain('Turn off')
  })

  it('names the whole inbox instead of a label', () => {
    const markup = render(
      {
        senderEmails: ['coach@example.test'],
        labelIds: ['INBOX'],
        blockedSenderEmails: ['bank@example.test'],
      },
      true,
    )
    expect(markup).toContain('What we watch')
    expect(markup).toContain('Everything in your inbox')
    expect(markup).not.toContain('INBOX')
    expect(markup).toContain('aria-label="Turn off Everything in your inbox"')
    expect(markup).not.toContain('Turn off coach@example.test')
  })

  it('lets a parent turn off one sender only while checking is on and others remain', () => {
    const two = {
      senderEmails: ['school@example.test', 'coach@example.test'],
      labelIds: [],
    }
    const one = { senderEmails: ['school@example.test'], labelIds: [] }
    expect(render(two, true)).toContain('aria-label="Turn off school@example.test"')
    expect(render(two, false)).not.toContain('Turn off')
    expect(render(one, true)).not.toContain('Turn off')
  })
})
