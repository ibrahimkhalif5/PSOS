import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AccountDeletionReasonField } from '../components/AccountDeletionReasonField'
import {
  accountDeletionReasonExplanationError,
  buildAccountDeletionRequest,
  updateAccountDeletionReason,
} from './accountDeletionReason'

const reasons = [
  ['not_using_service', 'I no longer use ParentSOS'],
  ['privacy_concerns', 'Privacy concerns'],
  ['technical_issues', 'Technical issues'],
  ['too_many_notifications', 'Too many notifications'],
  ['other', 'Other'],
]

function renderReasonField(reason, reasonExplanation = '') {
  return renderToStaticMarkup(createElement(AccountDeletionReasonField, {
    reasons,
    reason,
    onReasonChange: () => {},
    reasonExplanation,
    onReasonExplanationChange: () => {},
  }))
}

describe('account-deletion reason explanation', () => {
  it('shows a required textarea when Other is selected', () => {
    const next = updateAccountDeletionReason({
      reason: 'privacy_concerns',
      reasonExplanation: '',
    }, 'other')
    const markup = renderReasonField(next.reason, next.reasonExplanation)

    expect(next.reason).toBe('other')
    expect(markup).toContain('Please tell us why you&#x27;re leaving')
    expect(markup).toContain('Please provide a brief explanation...')
    expect(markup).toContain('required=""')
    expect(markup).toContain('maxLength="1000"')
  })

  it('requires a non-blank explanation before review can continue', () => {
    expect(accountDeletionReasonExplanationError('other', '')).toBe(
      'Please provide a brief explanation before continuing.',
    )
    expect(accountDeletionReasonExplanationError('other', '   ')).toBe(
      'Please provide a brief explanation before continuing.',
    )
    expect(accountDeletionReasonExplanationError('other', 'A reason')).toBe('')
    expect(accountDeletionReasonExplanationError('privacy_concerns', '')).toBe('')
  })

  it('hides and clears the explanation for another reason, then shows it empty when Other is selected again', () => {
    const otherSelection = { reason: 'other', reasonExplanation: 'Not useful' }
    const otherMarkup = renderReasonField(
      otherSelection.reason,
      otherSelection.reasonExplanation,
    )
    expect(otherMarkup).toContain('Not useful')

    const differentReason = updateAccountDeletionReason(
      otherSelection,
      'technical_issues',
    )
    expect(differentReason).toEqual({
      reason: 'technical_issues',
      reasonExplanation: '',
    })
    expect(renderReasonField(differentReason.reason, differentReason.reasonExplanation))
      .not.toContain("Please tell us why you're leaving")

    const otherAgain = updateAccountDeletionReason(differentReason, 'other')
    expect(otherAgain.reasonExplanation).toBe('')
    expect(renderReasonField(otherAgain.reason, otherAgain.reasonExplanation))
      .toContain('Please tell us why you&#x27;re leaving')
  })

  it('includes the trimmed explanation in the confirmed deletion request', () => {
    expect(buildAccountDeletionRequest({
      scope: 'account',
      reason: 'other',
      reasonExplanation: '  Not useful  ',
      currentPassword: 'P@ssw0rd-Example',
    })).toEqual({
      confirmDeletion: true,
      scope: 'account',
      reason: 'other',
      reasonExplanation: 'Not useful',
      currentPassword: 'P@ssw0rd-Example',
    })
  })
})
