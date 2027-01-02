import { describe, expect, it } from 'vitest'
import { getCalendarStep, getCheckingLimit, getGmailStep, getStepStates, haveSameChoices, countChoices, withoutChoice } from './connectionSetup'

describe('connection setup steps', () => {
  it('follows what is saved for Gmail', () => {
    expect(getGmailStep({ preferences: { senderEmails: [], labelIds: [] }, monitoring: { enabled: false } })).toBe('choose')
    expect(getGmailStep({ preferences: { senderEmails: [], labelIds: [], blockedSenderEmails: ['a@b.ca'] }, monitoring: { enabled: false } })).toBe('choose')
    expect(getGmailStep({ preferences: { senderEmails: ['a@b.ca'], labelIds: [] }, monitoring: { enabled: false } })).toBe('turn-on')
    expect(getGmailStep({ preferences: { senderEmails: [], labelIds: ['Label_1'] }, monitoring: { enabled: true } })).toBe('done')
  })

  it('follows what is saved for Calendar', () => {
    expect(getCalendarStep([])).toBe('choose')
    expect(getCalendarStep(undefined)).toBe('choose')
    expect(getCalendarStep(['primary'])).toBe('done')
  })

  it('marks earlier steps complete and later steps upcoming', () => {
    expect(getStepStates(['a', 'b', 'c'], 1).map((step) => step.state)).toEqual(['complete', 'current', 'upcoming'])
    expect(getStepStates(['a', 'b'], 2).map((step) => step.state)).toEqual(['complete', 'complete'])
  })

  it('warns early when this person cannot turn on checking', () => {
    expect(getCheckingLimit(null)).toBe('')
    expect(getCheckingLimit({ household: { role: 'owner' } })).toBe('')
    expect(getCheckingLimit({ household: { role: 'coparent' } })).toContain('Only the household owner')
    expect(getCheckingLimit({ household: { role: null } })).toContain('Set up your household')
  })

  it('compares choices without caring about order', () => {
    expect(haveSameChoices({ senderEmails: ['a', 'b'] }, { senderEmails: ['b', 'a'], labelIds: [] })).toBe(true)
    expect(haveSameChoices({ senderEmails: ['a'] }, { blockedSenderEmails: ['a'] })).toBe(false)
  })
})

describe('withoutChoice', () => {
  it('removes one sender and leaves every other choice alone', () => {
    const saved = { senderEmails: ['a@example.test', 'b@example.test'], labelIds: ['L1'], blockedSenderEmails: ['c@example.test'], blockedLabelIds: [], updatedAt: 'x' }
    expect(withoutChoice(saved, 'senderEmails', 'a@example.test')).toEqual({
      senderEmails: ['b@example.test'], labelIds: ['L1'], blockedSenderEmails: ['c@example.test'], blockedLabelIds: [],
    })
    expect(countChoices(saved)).toBe(3)
    expect(countChoices()).toBe(0)
  })
})
