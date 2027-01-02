import { describe, expect, it } from 'vitest'
import { canTypeInstead, getDownloadErrorMessage, getFileSelectionError, getFileSourceErrors, getSourceErrorMessage, getSourceTitle, getTextSourceErrors, maxSourceFileBytes } from './sourcePresentation'
import { describeSync, describeSyncResult, getMonitoringErrorMessage, hasAllowedSelection, isReconnectRequired } from './gmailMonitoringPresentation'

const file = (name, size = 10) => ({ name, size })

describe('source form rules', () => {
  it('matches the API text limits and requires approval', () => {
    expect(getTextSourceErrors({ kind: 'note', title: '', text: 'x'.repeat(5_000), approved: true })).toEqual({})
    expect(getTextSourceErrors({ kind: 'note', title: '', text: 'x'.repeat(5_001), approved: true })).toHaveProperty('text')
    expect(getTextSourceErrors({ kind: 'typed_document', title: '', text: 'x'.repeat(5_001), approved: true })).toEqual({})
    expect(Object.keys(getTextSourceErrors({ kind: 'note', title: 'x'.repeat(201), text: ' ', approved: false }))).toEqual(['text', 'title', 'approved'])
  })

  it('checks file count, type and size before uploading', () => {
    expect(getFileSelectionError([file('a.pdf'), file('b.JPG'), file('c.xlsx', maxSourceFileBytes)])).toBe('')
    expect(getFileSelectionError(['a', 'b', 'c', 'd'].map((name) => file(`${name}.pdf`)))).toContain('up to 3 files')
    expect(getFileSelectionError([file('photo.heic')])).toContain('isn’t supported')
    expect(getFileSelectionError([file('a.pdf', 0)])).toContain('is empty')
    expect(getFileSelectionError([file('a.pdf', maxSourceFileBytes + 1)])).toContain('larger than 8 MB')
    expect(getFileSelectionError([file('a.pdf', maxSourceFileBytes), file('b.pdf', maxSourceFileBytes)])).toContain('16 MB')
    expect(getFileSourceErrors({ title: '', files: [], approved: true })).toEqual({ files: 'Choose at least one file.' })
  })

  it('offers typing when a file cannot be used', () => {
    expect(canTypeInstead({ code: 'FILE_UNREADABLE' })).toBe(true)
    expect(canTypeInstead({ code: 'SOURCE_DUPLICATE' })).toBe(false)
    expect(getSourceErrorMessage({ code: 'FILE_UNREADABLE' })).toContain('type the contents instead')
    expect(getDownloadErrorMessage({ code: 'FILE_UNREADABLE' })).not.toContain('type')
    expect(getDownloadErrorMessage({ code: 'ATTACHMENT_NOT_FOUND' })).toBe('This file is no longer available.')
    expect(getSourceErrorMessage({ status: 500, message: 'raw server text' })).toBe('Something went wrong. Please try again.')
  })

  it('names emails by date because the API does not store subjects', () => {
    expect(getSourceTitle({ kind: 'gmail_email', receivedAt: '2026-12-29T12:00:00Z' })).toContain('Email received')
    expect(getSourceTitle({ kind: 'note' })).toBe('Untitled note')
  })
})

describe('email checking messages', () => {
  it('needs an allowed sender or label, not only blocked ones', () => {
    expect(hasAllowedSelection({ senderEmails: [], labelIds: [], blockedSenderEmails: ['a@example.test'] })).toBe(false)
    expect(hasAllowedSelection({ senderEmails: ['a@example.test'], labelIds: [] })).toBe(true)
  })

  it('describes sync state and results', () => {
    expect(describeSync(null)).toBe('')
    expect(describeSync({ status: 'idle' })).toBe('No check has run yet.')
    expect(describeSync({ status: 'failed', failure: 'rate_limited' })).toContain('slow down')
    expect(describeSyncResult({ registered: 1, hasMore: false })).toBe('1 new email found.')
    expect(describeSyncResult({ registered: 0, hasMore: true })).toBe('No new email found. There is more to check.')
    expect(getMonitoringErrorMessage({ code: 'GMAIL_MONITORING_CHANGED' })).toContain('Reload the page')
    expect(isReconnectRequired({ status: 409, code: 'GMAIL_MONITORING_CHANGED' })).toBe(false)
    expect(isReconnectRequired({ status: 409, code: 'CALENDAR_RECONNECT_REQUIRED' })).toBe(true)
  })
})
