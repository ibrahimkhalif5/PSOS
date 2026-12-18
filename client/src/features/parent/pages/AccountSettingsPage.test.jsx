import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AccountDeletionInlineError } from '../components/AccountDeletionInlineError'
import { AccountDeletionPasswordField } from '../components/AccountDeletionPasswordField'
import AccountSettingsPage from './AccountSettingsPage'
import { accountDeletionErrorMessage } from './accountDeletionErrorMessage'

function renderPage() {
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    null,
    createElement(AccountSettingsPage),
  ))
}

describe('account settings deletion controls', () => {
  it('keeps deletion fields inside a closed account-management dialog', () => {
    const markup = renderPage()
    const dialogStart = markup.indexOf('<dialog')
    const dialogMarkup = markup.slice(dialogStart)

    expect(markup).toContain('Manage Your Account')
    expect(dialogStart).toBeGreaterThan(markup.indexOf('account-management-trigger'))
    expect(markup.slice(0, dialogStart)).not.toContain('Reason for leaving')
    expect(markup.slice(dialogStart, markup.indexOf('>', dialogStart))).not.toContain(' open')
    expect(dialogMarkup).toContain('Delete my account only')
    expect(dialogMarkup).toContain('Delete my account and household')
    expect(dialogMarkup).toContain('Reason for leaving')
    expect(dialogMarkup).toContain('privacy_concerns')
    expect(dialogMarkup).not.toContain('Current password')
    expect(dialogMarkup).toContain('I understand this action is permanent')
  })

  it('explains household requirements in plain language', () => {
    const markup = renderPage()

    expect(markup).toContain('If you’re a co-parent, leave the shared household before deleting your account')
    expect(markup).toContain('If you own a household, it will also be deleted with your account')
    expect(markup).toContain('Choose this only if you’re the primary owner')
    expect(markup).toContain('Ask the co-parent to leave the household first')
    expect(markup).not.toContain('The current service')
    expect(markup).not.toContain('accepted household membership')
  })

  it('distinguishes deletion errors by the backend error code', () => {
    expect(accountDeletionErrorMessage({
      code: 'RECENT_AUTHENTICATION_REQUIRED',
      message: 'Verify your password or sign in again before requesting deletion.',
    })).toBe('Please verify your identity before deleting your account. Enter your current password or sign in again.')

    expect(accountDeletionErrorMessage({
      code: 'INVALID_CREDENTIALS',
      message: 'The current password is incorrect.',
    })).toBe('The current password is incorrect.')

    const coparentMessage = accountDeletionErrorMessage({
      code: 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED',
      message: 'Leave the shared household or contact its owner before deleting this account.',
    })
    expect(coparentMessage).toBe('Your account is still linked to a shared household. Ask the primary owner to remove you before deleting your account.')

    const ownerMessage = accountDeletionErrorMessage({
      code: 'HOUSEHOLD_OWNER_REQUIRED',
      message: 'Only the primary household owner may request household deletion.',
    })
    expect(ownerMessage).toBe('Only the primary household owner can delete this household. Contact the owner for help.')

    const sharedHouseholdMessage = accountDeletionErrorMessage({
      code: 'SHARED_HOUSEHOLD_DELETION_BLOCKED',
      message: 'This account owns a household with another adult. Shared-household deletion is not supported.',
    })
    expect(sharedHouseholdMessage).toBe('Your account can’t be deleted while another adult is part of the household. Please contact ParentSOS support for help.')

    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_RATE_LIMITED',
      message: 'Too many account deletion requests. Try again later.',
    })).toBe('You’ve tried to delete your account too many times. Please wait and try again later.')
  })

  it('preserves unexpected backend errors instead of replacing them with an authentication warning', () => {
    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_FAILED',
      message: 'The account could not be deleted.',
    })).toBe('The account could not be deleted.')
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
    expect(markup).toContain('ask the primary owner to remove you from the household first')
    expect(markup).toContain('return here and delete your account')
  })

  it('keeps recent-authentication errors separate from membership errors', () => {
    const markup = renderToStaticMarkup(createElement(AccountDeletionInlineError, {
      code: 'RECENT_AUTHENTICATION_REQUIRED',
      message: 'Please verify your identity before deleting your account. Enter your current password or sign in again.',
    }))

    expect(markup).toContain('Please verify your identity before deleting your account.')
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
  })
})
