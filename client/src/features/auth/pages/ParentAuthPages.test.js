import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import ParentLogin from './ParentLogin'
import ParentRegister from './ParentRegister'
import ForgotPassword from './ForgotPassword'

function renderInRouter(element, initialEntry) {
  return renderToStaticMarkup(createElement(
    MemoryRouter,
    { initialEntries: [initialEntry] },
    element,
  ))
}

describe('parent authentication pages', () => {
  it('renders the compact registration card, required consent, and password visibility controls', () => {
    const markup = renderInRouter(createElement(ParentRegister), {
      pathname: '/register',
      state: { from: { pathname: '/accept-invitation', hash: '#token=invitation-token' } },
    })

    expect(markup).toContain('parent-auth-page-register')
    expect(markup).toContain('CREATE YOUR PARENTSOS ACCOUNT')
    expect(markup).toContain('A lighter mental load starts here.')
    expect(markup).not.toContain('Create an account to organize your family')
    expect(markup).toContain('autoComplete="given-name"')
    expect(markup).toContain('autoComplete="family-name"')
    expect(markup).toContain('autoComplete="email"')
    expect(markup).toContain('autoComplete="new-password"')
    expect(markup).toContain('placeholder="e.g. Alex"')
    expect(markup).toContain('placeholder="e.g. Morgan"')
    expect(markup).toContain('placeholder="you@example.com"')
    expect(markup).toContain('placeholder="Create a password"')
    expect(markup).toContain('placeholder="Re-enter your password"')
    expect(markup).toContain('First name <span class="registration-required-indicator" aria-hidden="true">*</span>')
    expect(markup).toContain('Email address <span class="registration-required-indicator" aria-hidden="true">*</span>')
    expect(markup).toContain('Password <span class="registration-required-indicator" aria-hidden="true">*</span>')
    expect(markup).toContain('Confirm password <span class="registration-required-indicator" aria-hidden="true">*</span>')
    expect(markup).not.toContain('Last name <span class="registration-required-indicator"')
    expect(markup).toContain('I&#x27;m 18 or older.')
    expect(markup).toContain('Terms of Use')
    expect(markup).toContain('href="/terms-of-service?returnTo=%2Fregister"')
    expect(markup).toContain('Privacy Policy')
    expect(markup).toContain('href="/privacy-policy?returnTo=%2Fregister"')
    expect(markup).toContain('<fieldset class="registration-fields">')
    expect(markup).toContain('name="ageConfirmed"')
    expect(markup).toContain('type="checkbox" required="" name="ageConfirmed"')
    expect(markup).toContain('type="checkbox" required="" name="legalConsent"')
    expect(markup).toContain('class="button parent-submit" type="submit" disabled=""')
    expect(markup).toContain('Continue with Google')
    expect(markup).toContain('Continue with Apple')
    expect(markup).toContain('parent-social-google-wrap')
    expect(markup).toContain('parent-social-apple')
    expect(markup).toContain('disabled="" title="Apple sign-in is not available yet."')
    expect(markup).not.toContain('VITE_GOOGLE_CLIENT_ID')
    expect(markup).toContain('OR SIGN UP WITH')
    expect(markup).toContain('Already have an account?')
    expect(markup.indexOf('Create account')).toBeLessThan(markup.indexOf('OR SIGN UP WITH'))
    expect(markup.indexOf('OR SIGN UP WITH')).toBeLessThan(markup.indexOf('Continue with Google'))
    expect(markup).not.toContain('registration-gate-help')
    expect(markup).not.toContain('policy acknowledgement; it does not authorize')
    expect(markup).not.toContain('After registration, verify your email address')
    expect(markup).toContain('aria-label="Show password"')
    expect(markup).toContain('aria-controls="register-password"')
    expect(markup).not.toContain('parent-auth-page-split')
  })

  it('renders the centered login, social sign-in UI, password controls, and account navigation', () => {
    const markup = renderInRouter(createElement(ParentLogin), {
      pathname: '/login',
      state: { parentSessionCheckedUnauthenticated: true },
    })

    expect(markup).toContain('parent-auth-page-login')
    expect(markup).toContain('Welcome back')
    expect(markup).toContain('Your family space is ready when you are.')
    expect(markup).toContain('Continue with Google')
    expect(markup).not.toContain('Continue with Apple')
    expect(markup).not.toContain('VITE_GOOGLE_CLIENT_ID')
    expect(markup).toContain('parent-auth-divider')
    expect(markup).toContain('autoComplete="email"')
    expect(markup).toContain('autoComplete="current-password"')
    expect(markup).toContain('Forgot password?')
    expect(markup).toContain('Create an account')
    expect(markup).toContain('Keep me signed in')
    expect(markup).not.toContain('Sessions always expire after 24 hours')
    expect(markup).toContain('type="checkbox" disabled=""')
    expect(markup).toContain('aria-pressed="false"')
    expect(markup).not.toContain('parent-auth-page-split')
    expect(markup).not.toContain('Remember me')
  })

  it('returns from Forgot Password to the validated source page when supplied', () => {
    const markup = renderInRouter(createElement(ForgotPassword), {
      pathname: '/forgot-password',
      state: { email: 'parent@example.test', returnTo: { pathname: '/parent/settings' } },
    })

    expect(markup).toContain('href="/parent/settings"')
    expect(markup).toContain('Back to Account Settings')
  })
})
