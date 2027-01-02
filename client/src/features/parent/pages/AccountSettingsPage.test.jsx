import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AccountDeletionInlineError } from '../components/AccountDeletionInlineError'
import { AccountDeletionOptions } from '../components/AccountDeletionOptions'
import { AccountDeletionPasswordField } from '../components/AccountDeletionPasswordField'
import { DeletionReasonDetails } from '../components/DeletionReasonDetails'
import { ChangePasswordCard } from '../components/ChangePasswordCard'
import AccountSettingsPage from './AccountSettingsPage'
import { getAccountDeletionConfirmationCopy } from './accountDeletionConfirmationCopy'
import { getAccountDeletionSituation } from './accountDeletionSituation'
import {
  buildAccountDeletionRequest,
  getAccountDeletionCurrentPasswordError,
} from './accountDeletionForm'
import { accountDeletionErrorMessage } from './accountDeletionErrorMessage'

function renderPage(state) {
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    { initialEntries: [{ pathname: '/', state }] },
    createElement(AccountSettingsPage),
  ))
}

function renderOptions(kind, choice = 'account') {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(AccountDeletionOptions, { kind, choice, onChoose: () => {}, familyName: 'The Rivera Family' })))
}

describe('account settings deletion controls', () => {
  it('offers Privacy Policy and Terms of Use as in-app dialog triggers', () => {
    const markup = renderPage()
    const policyControls = markup.slice(markup.indexOf('class="settings-policy-links"'), markup.indexOf('</div>', markup.indexOf('class="settings-policy-links"')))

    expect(policyControls).toContain('Read the current Privacy Policy')
    expect(policyControls).toContain('Terms of Use')
    expect(policyControls.match(/aria-haspopup="dialog"/g)).toHaveLength(2)
    expect(policyControls).not.toContain('href="/privacy-policy"')
    expect(policyControls).not.toContain('href="/terms-of-service"')
  })

  it('describes each kind of deletion in the last confirmation', () => {
    const account = getAccountDeletionConfirmationCopy('account')
    expect(account.title).toBe('Delete your account?')
    expect(account.description).not.toMatch(/family/i)
    expect(account.description).toContain('can’t be undone')

    const family = getAccountDeletionConfirmationCopy('household')
    expect(family.title).toBe('Delete your account and family?')
    expect(family.description).toContain('your family and everyone you added to it')
    expect(family.description).toContain('can’t be undone')
  })

  it('keeps deletion inside a closed dialog and hides the form until the family details are known', () => {
    const markup = renderPage()
    const dialogStart = markup.indexOf('<dialog')

    expect(markup).toContain('Manage Your Account')
    expect(dialogStart).toBeGreaterThan(markup.indexOf('account-management-title'))
    expect(markup.slice(dialogStart, markup.indexOf('>', dialogStart))).not.toContain(' open')
    expect(markup.slice(dialogStart)).toContain('Checking your family details…')
    expect(markup).not.toContain('Why are you leaving?')
  })

  it('decides what can be deleted from the person’s place in the family', () => {
    const coParent = (membershipStatus) => ({ membershipStatus })
    expect(getAccountDeletionSituation({ role: null, coParent: null })).toEqual({ kind: 'no-family', scope: 'account' })
    expect(getAccountDeletionSituation({ role: 'coparent', coParent: coParent('accepted') })).toEqual({ kind: 'coparent', scope: null })
    expect(getAccountDeletionSituation({ role: 'owner', coParent: coParent('accepted') })).toEqual({ kind: 'shared-owner', scope: null })
    expect(getAccountDeletionSituation({ role: 'owner', coParent: coParent('not_joined') })).toEqual({ kind: 'owner', scope: 'household' })
    expect(getAccountDeletionSituation({ role: 'owner', coParent: coParent('removed') })).toEqual({ kind: 'owner', scope: 'household' })
  })

  it('never offers deletion when the family details are missing', () => {
    expect(getAccountDeletionSituation(null).scope).toBeNull()
    expect(getAccountDeletionSituation({ role: 'owner' }).scope).toBeNull()
    expect(renderOptions('unknown')).toContain('We couldn’t check your family details')
  })

  it('offers a box to type in only when the reason is Other', () => {
    const render = (reason) => renderToStaticMarkup(createElement(DeletionReasonDetails, { reason, value: 'Moving', onChange: () => {} }))
    expect(render('other')).toContain('Tell us why (optional)')
    expect(render('other')).toContain('6 of 500')
    expect(render('privacy_concerns')).toBe('')
    expect(render('')).toBe('')
  })

  it('submits the Other reason using the existing API contract', () => {
    const input = { confirmDeletion: true, scope: 'account', reason: 'other' }
    expect(buildAccountDeletionRequest(input)).toEqual(input)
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

  it('always shows both options and lets the person pick either one', () => {
    for (const kind of ['no-family', 'owner', 'coparent', 'shared-owner']) {
      for (const choice of ['account', 'household']) {
        const markup = renderOptions(kind, choice)
        expect(markup).toContain('<strong>Delete my account</strong>')
        expect(markup).toContain('<strong>Delete my account and family</strong>')
        expect(markup).not.toContain('disabled')
        expect(markup.match(/checked=""/g)).toHaveLength(1)
      }
    }
  })

  it('says what to do first when the picked option is not allowed yet', () => {
    expect(renderOptions('no-family', 'account')).not.toContain('delete-lock')
    expect(renderOptions('no-family', 'household')).toContain('You don’t have a family to delete.')
    expect(renderOptions('owner', 'household')).not.toContain('delete-lock')
    expect(renderOptions('owner', 'account')).toContain('because you’re the only parent in <b>The Rivera Family</b>. To leave, choose <b>Delete my account and family</b>.')
    expect(renderOptions('coparent', 'account')).toContain('Ask the primary parent to remove you from the family first.')
    expect(renderOptions('coparent', 'household')).toContain('Only the primary parent can do that.')
    expect(renderOptions('shared-owner', 'account')).toContain('because you’re the primary parent of <b>The Rivera Family</b>.')
    expect(renderOptions('shared-owner', 'household')).toContain('because another parent is connected. Remove them in <b>My Family</b> first.')
    expect(renderOptions('shared-owner', 'household')).toContain('href="/parent/family"')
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
    expect(coparentMessage).toBe('You’re still connected to a family. Ask the primary parent to remove you in My Family, then try again.')

    const ownerMessage = accountDeletionErrorMessage({
      code: 'HOUSEHOLD_OWNER_REQUIRED',
      message: 'Only the primary household owner may request household deletion.',
    })
    expect(ownerMessage).toBe('Only the primary parent can delete a family. Reload this page and try again.')

    const sharedHouseholdMessage = accountDeletionErrorMessage({
      code: 'SHARED_HOUSEHOLD_DELETION_BLOCKED',
      message: 'This account owns a household with another adult. Shared-household deletion is not supported.',
    })
    expect(sharedHouseholdMessage).toBe('Another parent is still connected. Remove them in My Family, then try again.')

    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_RATE_LIMITED',
      message: 'Too many account deletion requests. Try again later.',
    })).toBe('You’ve tried to delete your account several times. Please wait before trying again.')
  })

  it('shows a safe next step for unexpected backend errors without exposing raw text', () => {
    expect(accountDeletionErrorMessage({
      code: 'ACCOUNT_DELETION_FAILED',
      message: 'MongoServerError: transaction aborted at internal/db.js:54',
    })).toBe('We could not delete your account right now. Please try again later. If the problem continues, contact ParentsOS support.')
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

    expect(markup).toContain('You can’t delete your account yet')
    expect(markup).toContain('The Rivera Family')
    expect(markup).not.toContain('name isn’t available')
    expect(markup).toContain('Ask the primary parent to remove you in My Family, then try again.')
  })

  it('keeps recent-authentication errors separate from membership errors', () => {
    const markup = renderToStaticMarkup(createElement(AccountDeletionInlineError, {
      code: 'RECENT_AUTHENTICATION_REQUIRED',
      message: 'Enter your current password to confirm deletion. If you use Google, sign in again to continue.',
    }))

    expect(markup).toContain('Enter your current password to confirm deletion.')
    expect(markup).not.toContain('You can’t delete your account yet')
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

describe('changing a password while signed in', () => {
  const render = (props) => renderToStaticMarkup(createElement(ChangePasswordCard, { email: 'alex@example.com', ...props }))

  it('stays on the page instead of sending the person to the forgot-password page', () => {
    const markup = render({ registrationMethod: 'email_password' })
    expect(markup).toContain('>Change password</button>')
    expect(markup).not.toContain('disabled')
    expect(renderPage()).not.toContain('forgot-password')
    expect(renderPage()).not.toContain('Request password reset')
  })

  it('is not shown to people who sign in with Google', () => {
    expect(render({ registrationMethod: 'google' })).toBe('')
  })

  it('stays hidden until the sign-in method is known', () => {
    expect(render({ registrationMethod: '' })).toBe('')
  })
})
