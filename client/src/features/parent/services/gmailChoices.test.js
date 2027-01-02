import { describe, expect, it } from 'vitest'
import { buildChoices, startsWholeInbox } from './gmailChoices'

const choices = {
  senderEmails: ['school@example.test', 'coach@example.test'],
  labelIds: [],
  blockedSenderEmails: ['bank@example.test'],
  blockedLabelIds: [],
}

describe('buildChoices', () => {
  it('saves only the chosen people', () => {
    expect(buildChoices('people', { ...choices, labelIds: ['INBOX'] })).toEqual({
      senderEmails: choices.senderEmails,
      labelIds: [],
      blockedSenderEmails: [],
      blockedLabelIds: [],
    })
  })

  it('saves the whole inbox and who is left out', () => {
    expect(buildChoices('inbox', choices)).toEqual({
      senderEmails: [],
      labelIds: ['INBOX'],
      blockedSenderEmails: ['bank@example.test'],
      blockedLabelIds: [],
    })
  })

  it('keeps labels chosen earlier, and never both picks and leaves out one person', () => {
    const before = {
      ...choices,
      labelIds: ['Label_1'],
      blockedSenderEmails: ['coach@example.test', 'ads@example.test'],
    }
    const next = buildChoices('people', before)
    expect(next.labelIds).toEqual(['Label_1'])
    expect(next.blockedSenderEmails).toEqual(['ads@example.test'])
    expect(buildChoices('inbox', before).labelIds).toEqual(['INBOX', 'Label_1'])
  })
})

describe('startsWholeInbox', () => {
  it('is true only when the inbox is new', () => {
    const inbox = { labelIds: ['INBOX'] }
    expect(startsWholeInbox(choices, inbox)).toBe(true)
    expect(startsWholeInbox(inbox, inbox)).toBe(false)
    expect(startsWholeInbox(inbox, choices)).toBe(false)
  })
})
