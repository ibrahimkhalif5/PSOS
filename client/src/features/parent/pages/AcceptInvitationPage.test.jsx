import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AcceptInvitationPage, { InvitationAccessActions } from './AcceptInvitationPage'

function renderWithRouter(element, initialEntry = '/accept-invitation#token=synthetic-token') {
  return renderToStaticMarkup(createElement(MemoryRouter, { initialEntries: [initialEntry] }, element))
}

describe('household invitation review experience', () => {
  it('shows a dedicated co-parent invitation review page without redirecting before authentication', () => {
    const markup = renderWithRouter(createElement(AcceptInvitationPage))
    expect(markup).toContain('Review your invitation')
    expect(markup).toContain('Co-parent')
    expect(markup).toContain('Checking your ParentSOS account')
    expect(markup).toContain('Sign in with the email address that received this invitation.')
    expect(markup).not.toContain('invitation service')
    expect(markup).not.toContain('Accept Invitation')
  })

  it('offers both existing-account and create-account actions while preserving the invitation return location', () => {
    const markup = renderWithRouter(createElement(InvitationAccessActions, {
      returnLocation: { pathname: '/accept-invitation', search: '?source=email', hash: '#token=synthetic-token' },
    }))

    expect(markup).toContain('Log In')
    expect(markup).toContain('Create Account')
    expect(markup).toContain('/login')
    expect(markup).toContain('/register')
  })
})
