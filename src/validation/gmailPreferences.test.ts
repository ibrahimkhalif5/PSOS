import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GMAIL_SENDER_PAGE_SIZE,
  MAX_GMAIL_SENDER_PAGE_SIZE,
  validateGmailPreferencesInput,
  validateGmailSearchTerm,
  validateGmailSenderSearchInput
} from './gmailPreferences.js';

describe('Gmail search validation', () => {
  it('uses a bounded default page and normalizes optional search text', () => {
    expect(validateGmailSenderSearchInput({ search: '  school  ' })).toEqual({
      success: true,
      value: {
        search: 'school',
        limit: DEFAULT_GMAIL_SENDER_PAGE_SIZE,
        pageToken: undefined
      }
    });
    expect(validateGmailSearchTerm(undefined)).toEqual({
      success: true,
      value: ''
    });
  });

  it('rejects invalid limits, oversized terms, and malformed page tokens', () => {
    expect(validateGmailSenderSearchInput({ limit: '0' }).success).toBe(false);
    expect(
      validateGmailSenderSearchInput({
        limit: String(MAX_GMAIL_SENDER_PAGE_SIZE + 1)
      }).success
    ).toBe(false);
    expect(validateGmailSenderSearchInput({ limit: '1.5' }).success).toBe(
      false
    );
    expect(
      validateGmailSearchTerm('x'.repeat(101)).success
    ).toBe(false);
    expect(
      validateGmailSenderSearchInput({ pageToken: 'not valid' }).success
    ).toBe(false);
  });
});

describe('Gmail preference validation', () => {
  it('normalizes and deduplicates selected senders and labels', () => {
    expect(
      validateGmailPreferencesInput({
        senderEmails: [
          ' Office@School.Example ',
          'office@school.example',
          'updates@daycare.example'
        ],
        labelIds: ['INBOX', 'Label_123', 'INBOX']
      })
    ).toEqual({
      success: true,
      value: {
        senderEmails: [
          'office@school.example',
          'updates@daycare.example'
        ],
        labelIds: ['INBOX', 'Label_123']
      }
    });
  });

  it('permits explicit empty selections and rejects invalid addresses or IDs', () => {
    expect(
      validateGmailPreferencesInput({ senderEmails: [], labelIds: [] })
    ).toEqual({
      success: true,
      value: { senderEmails: [], labelIds: [] }
    });
    expect(
      validateGmailPreferencesInput({
        senderEmails: ['not-an-email'],
        labelIds: ['INBOX/../../private']
      }).success
    ).toBe(false);
  });

  it('rejects missing arrays and unexpected fields', () => {
    expect(validateGmailPreferencesInput({ senderEmails: [] }).success).toBe(
      false
    );
    expect(
      validateGmailPreferencesInput({
        senderEmails: [],
        labelIds: [],
        userId: 'client-controlled'
      }).success
    ).toBe(false);
  });
});
