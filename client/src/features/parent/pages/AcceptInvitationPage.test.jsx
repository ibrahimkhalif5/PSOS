import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AcceptInvitationPage, { InvitationAccessActions, InvitationReview } from './AcceptInvitationPage'

const account = { id: 'account-1', email: 'sam@example.test' }
const returnLocation = { pathname: '/accept-invitation', search: '', hash: '#token=synthetic-token' }

function renderWithRouter(element, initialEntry = `/accept-invitation#token=${'a'.repeat(43)}`) {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [initialEntry] }, element))
}
const review = (props) => renderWithRouter(createElement(InvitationReview, { returnLocation, state: 'ready', account, ...props }))

describe('household invitation review experience', () => {
  it('welcomes the invited co-parent while the account is being checked', () => {
    const markup = renderWithRouter(createElement(AcceptInvitationPage))
    expect(markup).toContain('You’re invited to share the family load.')
    expect(markup).toContain('co-parent')
    expect(markup).toContain('Checking your account')
    expect(markup).not.toContain('Accept invitation')
  })

  it('explains a broken link instead of offering to accept it', () => {
    const markup = renderWithRouter(createElement(AcceptInvitationPage), '/accept-invitation#token=too-short')
    expect(markup).toContain('This invitation no longer works')
    expect(markup).not.toContain('Accept invitation')
  })

  it('offers both existing-account and create-account actions', () => {
    const markup = renderWithRouter(createElement(InvitationAccessActions, { returnLocation }))
    expect(markup).toContain('I already have an account')
    expect(markup).toContain('Create an account')
    expect(markup).toContain('/login')
    expect(markup).toContain('/register')
    expect(review({ account: null })).toContain('Use the email address that received the invitation.')
  })

  it('shows which account will join before accepting', () => {
    const markup = review({})
    expect(markup).toContain('sam@example.test')
    expect(markup).toContain('Accept invitation')
    expect(markup).toContain('Not you?')
    expect(markup).toContain('Not now')
  })

  it('gives the right next step when the invitation cannot be accepted yet', () => {
    expect(review({ state: 'wrong-email' })).toContain('Switch account')
    expect(review({ state: 'not-verified' })).toContain('/verify-email?email=sam%40example.test')
    expect(review({ state: 'check-failed', account: null })).toContain('Try again')
    for (const state of ['wrong-email', 'not-verified', 'link-refused']) expect(review({ state })).not.toContain('Accept invitation')
  })
})
