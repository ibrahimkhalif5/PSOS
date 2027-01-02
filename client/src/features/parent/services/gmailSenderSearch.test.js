import { describe, expect, it, vi } from 'vitest'
import { describeSenderSearch, filterSenders, mergeSenders, parseSenderAddress, scanSenders } from './gmailSenderSearch'

const school = { name: 'School', email: 'office@school.ca' }

describe('parseSenderAddress', () => {
  it('accepts one bare address and lowercases it', () => {
    expect(parseSenderAddress('  Office@School.ca ')).toBe('office@school.ca')
  })

  it.each(['', 'school', 'office@school', 'a@b.ca, c@d.ca', 'School <office@school.ca>', '.a@b.ca', 'a@-b.ca'])('rejects %j', (value) => {
    expect(parseSenderAddress(value)).toBeNull()
  })
})

describe('filterSenders', () => {
  const coach = { name: 'Coach Lee', email: 'lee@soccer.ca' }

  it('filters by name or address from the first letter', () => {
    expect(filterSenders([school, coach], 'c')).toEqual([school, coach])
    expect(filterSenders([school, coach], 'COA')).toEqual([coach])
    expect(filterSenders([school, coach], 'office@')).toEqual([school])
    expect(filterSenders([school, coach], '  ')).toEqual([school, coach])
  })
})

describe('scanSenders', () => {
  const start = { senders: [], nextPageToken: '', checked: 0 }
  const more = { senders: [], nextPageToken: 'more' }

  it('keeps reading older email until something matches', async () => {
    const fetchPage = vi.fn()
      .mockResolvedValueOnce({ senders: [{ name: 'Shop', email: 'a@shop.ca' }], nextPageToken: 'p2' })
      .mockResolvedValueOnce({ senders: [], nextPageToken: 'p3' })
      .mockResolvedValueOnce({ senders: [school], nextPageToken: 'p4' })
    const onBatch = vi.fn()
    await scanSenders({ fetchPage, known: start, getQuery: () => 'school', onBatch })
    expect(fetchPage.mock.calls.map(([input]) => input.pageToken)).toEqual([undefined, 'p2', 'p3'])
    expect(onBatch).toHaveBeenLastCalledWith({ senders: [{ name: 'Shop', email: 'a@shop.ca' }, school], nextPageToken: 'p4', checked: 150 })
  })

  it('stops at the limit and continues from there next time', async () => {
    const fetchPage = vi.fn().mockResolvedValue(more)
    const onBatch = vi.fn()
    await scanSenders({ fetchPage, known: { senders: [], nextPageToken: 'p2', checked: 50 }, getQuery: () => 'nobody', onBatch })
    expect(fetchPage).toHaveBeenCalledTimes(10)
    expect(fetchPage.mock.calls[0][0].pageToken).toBe('p2')
    expect(onBatch.mock.lastCall[0].checked).toBe(550)
  })

  it('looks for another match when one is already listed', async () => {
    const fetchPage = vi.fn().mockResolvedValueOnce(more).mockResolvedValueOnce({ senders: [{ name: 'School bus', email: 'bus@b.ca' }], nextPageToken: 'x' })
    await scanSenders({ fetchPage, known: { senders: [school], nextPageToken: 'p2', checked: 50 }, getQuery: () => 'school', onBatch: vi.fn() })
    expect(fetchPage).toHaveBeenCalledTimes(2)
  })

  it('reads one batch without a search, and stops when email runs out', async () => {
    const recent = vi.fn().mockResolvedValue(more)
    await scanSenders({ fetchPage: recent, known: start, getQuery: () => '', onBatch: vi.fn() })
    expect(recent).toHaveBeenCalledTimes(1)
    const last = vi.fn().mockResolvedValue({ senders: [] })
    await scanSenders({ fetchPage: last, known: start, getQuery: () => 'x', onBatch: vi.fn() })
    expect(last).toHaveBeenCalledTimes(1)
  })

  it('drops the batch when the scan was stopped', async () => {
    const onBatch = vi.fn()
    await scanSenders({ fetchPage: vi.fn().mockResolvedValue(more), known: start, getQuery: () => 'x', onBatch, isCurrent: () => false })
    expect(onBatch).not.toHaveBeenCalled()
  })
})

it('merges senders once each', () => {
  expect(mergeSenders([school], [school, { name: 'B', email: 'b@b.ca' }])).toHaveLength(2)
})

it('says how far the search went', () => {
  expect(describeSenderSearch({ search: 'x', count: 0, checked: 500, hasMore: true })).toContain('latest 500 emails')
  expect(describeSenderSearch({ search: 'x', count: 0, checked: 50, hasMore: false })).toContain('in this Gmail account')
  expect(describeSenderSearch({ search: 'x', count: 1, checked: 50, hasMore: true })).toContain('1 match')
})
