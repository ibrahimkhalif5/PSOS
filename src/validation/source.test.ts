import { describe, expect, it } from 'vitest';
import { validateManualSource, validateSourcePage } from './source.js';

const note = { kind: 'note', text: 'Original', submissionApproved: true };

describe('manual source validation', () => {
  it.each([['note', 5000], ['typed_document', 50000]] as const)(
    'counts Unicode code points for %s without changing text',
    (kind, limit) => {
      const input = { ...note, kind, text: '📄'.repeat(limit), title: '📚'.repeat(200) };
      expect(validateManualSource(input)).toEqual({ success: true, value: input });
      expect(validateManualSource({ ...input, text: input.text + ' ' }).success).toBe(false);
      expect(validateManualSource({ ...input, title: input.title + 'a' }).success).toBe(false);
    }
  );

  it.each([null, [], 'text', {}, { ...note, kind: 'email' }, { ...note, text: 1 },
    { ...note, text: '  \r\n' }, { ...note, text: '\ud800' }, { ...note, title: null },
    { ...note, title: '  ' }, { ...note, processingStatus: 'not_started' },
    { ...note, createdByUserId: 'other' }, { ...note, submissionApprovedAt: 'now' }
  ])('rejects invalid input %#', (body) => {
    expect(validateManualSource(body).success).toBe(false);
  });

  it.each([undefined, null, false, 'true', 1])('requires boolean approval %#', (submissionApproved) => {
    expect(validateManualSource({ ...note, submissionApproved })).toMatchObject({
      success: false, errors: { submissionApproved: expect.any(String) }
    });
  });

  it.each([{ limit: '0' }, { limit: '51' }, { limit: '1.5' }, { limit: ['1'] },
    { cursor: 'bogus' }, { cursor: ['abc'] }, { cursor: '' }, { householdId: 'other' }
  ])('rejects invalid list query %#', (query) => {
    expect(validateSourcePage(query).success).toBe(false);
  });

  it('defaults to 20 and accepts pages up to 50', () => {
    expect(validateSourcePage({})).toEqual({ success: true, value: { limit: 20 } });
    expect(validateSourcePage({ limit: '50' })).toEqual({ success: true, value: { limit: 50 } });
  });
});
