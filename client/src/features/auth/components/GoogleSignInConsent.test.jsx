import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { GoogleAuthentication } from './GoogleAuthentication'
import { getGoogleSignInConsentDescription } from '../services/googleSignInConsent'

describe('shared Google authentication entry point', () => {
  it('renders the same Google credential entry point before conditionally showing consent', () => {
    const markup = renderToStaticMarkup(createElement(
      MemoryRouter,
      null,
      createElement(GoogleAuthentication),
    ))
    expect(markup).toContain('class="google-authentication"')
    expect(markup).toContain('Continue with Google')
    expect(markup).not.toContain('class="account-consent-dialog"')
  })

  it('uses the concise Google consent description while retaining registration-specific guidance', () => {
    expect(getGoogleSignInConsentDescription()).toBe('Please confirm your age and agree to our terms to continue.')
    expect(getGoogleSignInConsentDescription('registration')).toContain('before creating your account')
  })

})
