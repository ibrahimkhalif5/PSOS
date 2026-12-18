import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GoogleSignInTrigger } from './GoogleSignInButton'
import { getGoogleSignInConsentDescription } from '../services/googleSignInConsent'

describe('Google consent entry point', () => {
  it('uses a non-authenticating button that opens the consent dialog first', () => {
    const markup = renderToStaticMarkup(createElement(GoogleSignInTrigger, { onClick: () => {} }))
    expect(markup).toContain('aria-haspopup="dialog"')
    expect(markup).toContain('Continue with Google')
  })

  it('uses the concise Google consent description while retaining registration-specific guidance', () => {
    expect(getGoogleSignInConsentDescription()).toBe('Please confirm your age and agree to our terms to continue.')
    expect(getGoogleSignInConsentDescription('registration')).toContain('before creating your account')
  })
})
