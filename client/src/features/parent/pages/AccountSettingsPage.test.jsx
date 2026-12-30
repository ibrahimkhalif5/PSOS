import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AccountDeletionInlineError } from '../components/AccountDeletionInlineError'
import { AccountDeletionPasswordField } from '../components/AccountDeletionPasswordField'
import AccountSettingsPage from './AccountSettingsPage'
import { getAccountDeletionConfirmationCopy } from './accountDeletionConfirmationCopy'
import {
  buildAccountDeletionRequest,
  changeAccountDeletionReason,
  getAccountDeletionCurrentPasswordError,
  getAccountDeletionExplanationError,
} from './accountDeletionForm'
import { accountDeletionErrorMessage } from './accountDeletionErrorMessage'

function renderPage(state) {
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    { initialEntries: [{ pathname: '/', state }] },
    createElement(AccountSettingsPage),
  ))
}

describe('account settings deletion controls', () => {
  it('offers Privacy Policy and Terms of Use as in-app dialog triggers', () => {
    const markup = renderPage()
    const policyControls = markup.slice(markup.indexOf('class="settings-privacy-policy"'), markup.indexOf('</p>', markup.indexOf('class="settings-privacy-policy"')))

    expect(policyControls).toContain('Read the current Privacy Policy')
    expect(policyControls).toContain('Terms of Use')
    expect(policyControls.match(/aria-haspopup="dialog"/g)).toHaveLength(2)
    expect(policyControls).not.toContain('href="/privacy-policy"')
    expect(policyControls).not.toContain('href="/terms-of-service"')
  })

  it('describes personal account deletion and the co-parent removal prerequisite accurately', () => {
    const copy = getAccountDeletionConfirmationCopy('account')

    expect(copy.title).toBe('Delete your account?')
    expect(copy.description).toBe('Your personal ParentSOS account and associated personal records will be deleted. If you own a household, its family records will also be deleted after co-parent access is removed. If you are connected to a family as a co-parent, ask the household owner to remove your access in My Family settings before proceeding. Your deletion will not affect the other parent\'s separate ParentSOS account.')
    expect(copy.description).not.toMatch(/backups|Google data|deletion feedback/i)
  })

  it('describes household deletion and preserves the other parent’s independent account', () => {
    const copy = getAccountDeletionConfirmationCopy('household')

    expect(copy.title).toBe('Delete your account and household?')
    expect(copy.description).toBe('Your ParentsOS account, household, and associated family records will be deleted. Disconnect co-parent account before proceeding. The other parent\'s separate account will not be affected.')
    expect(copy.description).not.toMatch(/backups|Google data|deletion feedback/i)
  })

  it('keeps deletion fields inside a closed account-management dialog', () => {
    const markup = renderPage()
    const dialogStart = markup.indexOf('<dialog')
    const dialogMarkup = markup.slice(dialogStart)

    expect(markup).toContain('Manage Your Account')
    expect(dialogStart).toBeGreaterThan(markup.indexOf('account-management-trigger'))
    expect(markup.slice(0, dialogStart)).not.toContain('Reason for leaving')
    expect(markup.slice(dialogStart, markup.indexOf('>', dialogStart))).not.toContain(' open')
    expect(dialogMarkup).toContain('Delete my account</strong>')
    expect(dialogMarkup).toContain('Delete my account and household')
    expect(dialogMarkup).toContain('Reason for leaving')
    expect(dialogMarkup).toContain('privacy_concerns')
    expect(dialogMarkup).not.toContain('Current password')
    expect(dialogMarkup).toContain('I understand I can’t restore my account from ParentsOS.')
  })

  it('shows the required explanation field for Other and hides it for other reasons', () => {
    const otherMarkup = renderPage({
      resumeAccountDeletion: {
        scope: 'account',
        reason: 'other',
        explanation: '',
      },
    })
    const otherReasonMarkup = otherMarkup.slice(otherMarkup.indexOf('<dialog'))
    expect(otherReasonMarkup).toContain('Please tell us why you&#x27;re leaving')
    expect(otherReasonMarkup).toContain('placeholder="Briefly explain your reason. Do not include sensitive details."')
    expect(otherReasonMarkup).toContain('required=""')
    expect(otherReasonMarkup).toContain('maxLength="2000"')

    const otherReasonHiddenMarkup = renderPage({
      resumeAccountDeletion: {
        scope: 'account',
        reason: 'privacy_concerns',
      },
    })
    expect(otherReasonHiddenMarkup).not.toContain('Briefly explain your reason.')
  })

  it('validates, clears, restores, and submits an Other explanation', () => {
    const otherSelection = changeAccountDeletionReason(
      { reason: 'privacy_concerns', explanation: '' },
      'other',
    )
    expect(otherSelection).toEqual({ reason: 'other', explanation: '' })
    expect(getAccountDeletionExplanationError('other', '  ')).toBe(
      'Please tell us why you’re leaving before continuing.',
    )
    expect(getAccountDeletionExplanationError('other', 'A reason')).toBe('')

    const changedReason = changeAccountDeletionReason({
      reason: 'other',
      explanation: 'I have a different reason.',
    }, 'technical_issues')
    expect(changedReason).toEqual({ reason: 'technical_issues', explanation: '' })
    expect(changeAccountDeletionReason(changedReason, 'other')).toEqual({
      reason: 'other',
      explanation: '',
    })

    expect(buildAccountDeletionRequest({
      confirmDeletion: true,
      scope: 'account',
      reason: 'other',
      explanation: '  A brief explanation.  ',
      currentPassword: 'current-password',
    })).toEqual({
      confirmDeletion: true,
      scope: 'account',
      reason: 'other',
      explanation: 'A brief explanation.',
      currentPassword: 'current-password',
    })
  })

  it('requires a current password for email/password account deletion', () => {
    expect(getAccountDeletionCurrentPasswordError('email_password', '')).toBe(
      'Enter your current password to confirm account deletion.',
    )
    expect(getAccountDeletionCurrentPasswordError('email_password', 'current-password')).toBe('')
  })

  it('does not require a password for Google account deletion', () => {
    expect(getAccountDeletionCurrentPasswordError('google', '')).toBe('')
  })

  it('explains household requirements in plain language', () => {
    const markup = renderPage()

    expect(markup).toContain('If you have co-parent access, ask the primary owner to remove you in Family settings.')
    expect(markup).toContain('If you own the household, remove the co-parent there first.')
    expect(markup).toContain('Remove all co-parent access in Family settings before continuing.')
    expect(markup).not.toContain('request. Your choice is reviewed')
    expect(markup).not.toContain('permanent and cannot be undone')
    expect(markup).toContain('I understand I can’t restore my account from ParentsOS.')
  })

  it('distinguishes deletion errors by the backend error code', () => {
    expect(accountDeletionErrorMessage({
      code: 'RECENT_AUTHENTICATION_REQUIRED',
      message: 'Verify your password or sign in again before requesting deletion.',
    })).toBe('Enter your current password to confirm deletion. If you use Google, sign in again to continue.')

    expect(accountDeletionErrorMessage({
      code: 'GOOGLE_REAUTHENTICATION_REQUIRED',
    })).toBe('Sign in again with the same Google account to continue deleting your account.')

    expect(accountDeletionErrorMessage({
      code: 'INVALID_CREDENTIALS',
      message: 'The current password is incorrect.',
    })).toBe('That password is incorrect. Check it and try again.')

    const coparentMessage = accountDeletionErrorMessage({
      code: 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED',
      message: 'Leave the shared household or contact its owner before deleting this account.',
    })
    expect(coparentMessage).toBe('You still have access to a shared household. Ask the primary owner to remove you in Family settings, then return here and try again.')

    const ownerMessage = accountDeletionErrorMessage({
      code: 'HOUSEHOLD_OWNER_REQUIRED',
      message: 'Only the primary household owner may request household deletion.',
    })
    expect(ownerMessage).toBe('Only the primary household owner can delete a household. Choose “Delete my account” if you do not own a household.')

    const sharedHouseholdMessage = accountDeletionErrorMessage({
      code: 'SHARED_HOUSEHOLD_DELETION_BLOCKED',
      message: 'This account owns a household with another adult. Shared-household deletion is not supported.',
    })
    expect(sharedHouseholdMessage).toBe('Remove co-parent access in Family settings, then return to Account Settings and try again.')

    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_RATE_LIMITED',
      message: 'Too many account deletion requests. Try again later.',
    })).toBe('You’ve tried to delete your account several times. Please wait before trying again.')
  })

  it('shows a safe next step for unexpected backend errors without exposing raw text', () => {
    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_FAILED',
      message: 'MongoServerError: transaction aborted at internal/db.js:54',
    })).toBe('We could not delete your account right now. Please try again later. If the problem continues, contact ParentSOS support.')
  })

  it('maps form and session errors to clear user-facing next steps', () => {
    expect(accountDeletionErrorMessage({ code: 'VALIDATION_ERROR' }))
      .toBe('Check the deletion details and try again.')
    expect(accountDeletionErrorMessage({ code: 'UNAUTHENTICATED' }))
      .toBe('Your session has ended. Sign in again, then return to Account Settings.')
    expect(accountDeletionErrorMessage({ code: 'ORIGIN_NOT_ALLOWED' }))
      .toBe('This request could not be completed. Refresh Account Settings and try again.')
  })

  it('shows household-specific next steps only for the confirmed co-parent restriction code', () => {
    const markup = renderToStaticMarkup(createElement(AccountDeletionInlineError, {
      code: 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED',
      message: 'Leave the shared household or contact its owner before deleting this account.',
      household: { name: 'The Rivera Family' },
    }))

    expect(markup).toContain('Unable to delete your account')
    expect(markup).toContain('The Rivera Family')
    expect(markup).not.toContain('name isn’t available')
    expect(markup).toContain('Ask the primary owner to remove your access in Family settings')
    expect(markup).toContain('return to Account Settings and try again')
  })

  it('keeps recent-authentication errors separate from membership errors', () => {
    const markup = renderToStaticMarkup(createElement(AccountDeletionInlineError, {
      code: 'RECENT_AUTHENTICATION_REQUIRED',
      message: 'Enter your current password to confirm deletion. If you use Google, sign in again to continue.',
    }))

    expect(markup).toContain('Enter your current password to confirm deletion.')
    expect(markup).not.toContain('Unable to delete your account')
    expect(markup).not.toContain('shared household')
  })

  it('shows a current-password field only for email-and-password accounts', () => {
    const googleMarkup = renderToStaticMarkup(createElement(AccountDeletionPasswordField, {
      registrationMethod: 'google',
      value: '',
    }))
    const passwordMarkup = renderToStaticMarkup(createElement(AccountDeletionPasswordField, {
      registrationMethod: 'email_password',
      value: '',
    }))

    expect(googleMarkup).toBe('')
    expect(passwordMarkup).toContain('Current password')
    expect(passwordMarkup).toContain('autoComplete="current-password"')
    expect(passwordMarkup).toContain('required=""')
  })
})
