import { describe, expect, it } from 'vitest'
import {
  describeCheckingConsent,
  describeMonitoringScope,
} from './gmailMonitoringPresentation'

const person = { senderEmails: ['a@example.test'], labelIds: [] }
const inbox = {
  senderEmails: [],
  labelIds: ['INBOX'],
  blockedSenderEmails: ['b@example.test'],
}

describe('describeCheckingConsent', () => {
  it('covers people added later', () => {
    const text = describeCheckingConsent(person)
    expect(text).toContain('By checking this box, you agree')
    expect(text).toContain('from the people you choose, now or later')
    expect(text).not.toContain('inbox')
  })

  it('says plainly when it covers every new email', () => {
    expect(describeCheckingConsent(inbox)).toContain('every new email in your inbox')
  })

  it('names labels only when one was chosen before', () => {
    const scope = { ...person, labelIds: ['Label_1'] }
    expect(describeCheckingConsent(scope)).toContain('people and labels')
  })
})

describe('describeMonitoringScope', () => {
  it('counts people, or names the inbox and who is left out', () => {
    expect(describeMonitoringScope(person)).toBe('1 person')
    expect(describeMonitoringScope(inbox)).toBe('everything in your inbox · 1 left out')
  })
})
