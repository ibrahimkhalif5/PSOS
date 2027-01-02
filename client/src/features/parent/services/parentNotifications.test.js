import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getClashNotices,
  getComingUp,
  getInvitationNews,
  getReadIds,
  getReconnectNotices,
  loadNotifications,
  saveReadIds,
  timeAgo,
} from './parentNotifications'

// Wednesday January 9, 2030 at noon
const now = new Date(2030, 0, 9, 12)

function makeEvent(id, day, from, to) {
  return {
    id,
    summary: id,
    connectionId: 'one',
    calendarId: 'parent@example.test',
    start: { dateTime: new Date(2030, 0, day, from).toISOString() },
    end: { dateTime: new Date(2030, 0, day, to).toISOString() },
  }
}

const clash = [makeEvent('Soccer', 12, 10, 12), makeEvent('Dentist', 12, 11, 13)]

describe('what the bell shows', () => {
  it('tells about a lost Google account', () => {
    const [notice] = getReconnectNotices({ gmail: { reconnectRequiredCount: 1 } })
    expect(notice.text.join('')).toBe('Gmail needs reconnecting')
    expect(notice.state).toEqual({ connect: 'gmail' })
    expect(getReconnectNotices({ gmail: { reconnectRequiredCount: 0 } })).toEqual([])
  })

  it('tells about two events at the same time and opens that day', () => {
    const [notice] = getClashNotices(clash, now)
    expect(notice.text.join('')).toBe('Soccer and Dentist are at the same time')
    expect(notice.state).toEqual({ calendarDate: '2030-01-12' })
  })

  it('makes a new notice when the time changes', () => {
    const moved = [clash[0], makeEvent('Dentist', 12, 10, 13)]
    expect(getClashNotices(clash, now)[0].id).not.toBe(getClashNotices(moved, now)[0].id)
  })

  it('shows only events that start today or tomorrow', () => {
    const events = [
      makeEvent('Started', 9, 10, 14),
      makeEvent('Later today', 9, 15, 16),
      makeEvent('Tomorrow', 10, 9, 10),
      makeEvent('Friday', 11, 9, 10),
    ]
    const titles = getComingUp(events, now).map((item) => item.text[0])
    expect(titles).toEqual(['Later today', 'Tomorrow'])
  })

  it('says how long ago something happened', () => {
    expect(timeAgo(now, now)).toBe('Just now')
    expect(timeAgo(new Date(2030, 0, 9, 2), now)).toContain('10')
  })

  it('shows recent invitation news only', () => {
    const joined = (day) => ({
      coParent: {
        status: 'accepted',
        acceptedAt: new Date(2030, 0, day),
        user: { firstName: 'Sam' },
      },
    })
    expect(getInvitationNews(joined(8), now)[0].text.join('')).toBe(
      'Sam joined your family',
    )
    expect(getInvitationNews(joined(-20), now)).toEqual([])

    const invitation = {
      id: 'i1',
      email: 'sam@example.test',
      status: 'pending',
      createdAt: new Date(2030, 0, 1),
      expiresAt: new Date(2030, 0, 8),
    }
    expect(getInvitationNews({ invitations: [invitation] }, now)[0].kind).toBe('expired')
    const waiting = { ...invitation, expiresAt: new Date(2030, 0, 10) }
    expect(getInvitationNews({ invitations: [waiting] }, now)).toEqual([])
  })
})

describe('loading notifications', () => {
  const dashboard = { account: { id: 'u1' }, household: { role: 'owner' } }

  it('says when something could not load', async () => {
    const result = await loadNotifications({
      getDashboard: async () => dashboard,
      getCalendar: async () => ({ events: [], message: 'Not available' }),
      getInvitations: async () => ({}),
      now,
    })
    expect(result.incomplete).toBe(true)
  })

  it('does not ask for invitations for a co-parent', async () => {
    const getInvitations = vi.fn()
    const result = await loadNotifications({
      getDashboard: async () => ({ ...dashboard, household: { role: 'coparent' } }),
      getCalendar: async () => ({ events: [] }),
      getInvitations,
      now,
    })
    expect(getInvitations).not.toHaveBeenCalled()
    expect(result.incomplete).toBe(false)
  })
})

describe('remembering what was read', () => {
  const saved = new Map()
  beforeEach(() => {
    saved.clear()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key) => saved.get(key) ?? null,
        setItem: (key, value) => saved.set(key, value),
      },
    })
  })

  it('keeps each account apart and saves no private text', () => {
    const { id } = getClashNotices(clash, now)[0]
    saveReadIds('u1', [id])
    expect(getReadIds('u1', [id, 'other'])).toEqual([id])
    expect(getReadIds('u2', [id])).toEqual([])
    expect([...saved.values()].join()).not.toMatch(/example|Soccer/)
  })
})
