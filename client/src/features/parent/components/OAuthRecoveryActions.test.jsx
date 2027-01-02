import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { OAuthRecoveryActions } from './OAuthRecoveryActions'

describe('Google authorization recovery actions', () => {
  it('offers retry and skip for optional connection setup', () => {
    const markup = renderToStaticMarkup(createElement(OAuthRecoveryActions, {
      canSkip: true,
      onRetry: () => {},
      onSkip: () => {},
    }))

    expect(markup).toContain('Try again')
    expect(markup).toContain('Not now')
  })

  it('omits skip when the calling flow does not allow skipping', () => {
    const markup = renderToStaticMarkup(createElement(OAuthRecoveryActions, {
      canSkip: false,
      onRetry: () => {},
      onSkip: () => {},
    }))

    expect(markup).toContain('Try again')
    expect(markup).not.toContain('Not now')
  })
})
