import { describe, expect, it } from 'vitest'
import { getAccessLostNotices, getRequestedConnection } from './accessLost'

const counts = (connectedAccountCount, reconnectRequiredCount) => ({ connectedAccountCount, reconnectRequiredCount })

describe('lost Google access', () => {
  it('stays quiet while everything works or nothing is connected', () => {
    expect(getAccessLostNotices(undefined)).toEqual([])
    expect(getAccessLostNotices({ gmail: counts(2, 0), calendar: counts(0, 0) })).toEqual([])
  })

  it('names each service that stopped working', () => {
    const notices = getAccessLostNotices({ gmail: counts(0, 1), calendar: counts(0, 1) })
    expect(notices.map((notice) => notice.title)).toEqual([
      'We’ve lost access to your Gmail',
      'We’ve lost access to your Google Calendar',
    ])
  })

  it('says how many accounts are affected when there are several', () => {
    expect(getAccessLostNotices({ gmail: counts(1, 1) })[0].title).toBe('We’ve lost access to 1 of your 2 Gmail accounts')
    expect(getAccessLostNotices({ gmail: counts(0, 2) })[0].title).toBe('We’ve lost access to your Gmail accounts')
  })

  it('opens only a known connection', () => {
    expect(getRequestedConnection({ connect: 'gmail' })).toBe('gmail')
    expect(getRequestedConnection({ connect: 'other' })).toBe('')
    expect(getRequestedConnection(null)).toBe('')
  })
})
