import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ParentSOSToast } from './ParentSOSToast'

describe('ParentSOS toast', () => {
  it('keeps status notifications compact and provides an accessible dismiss control', () => {
    const markup = renderToStaticMarkup(createElement(ParentSOSToast, {
      toastId: 'test-error',
      type: 'error',
      title: 'Unable to sign in',
      description: 'Please check your details and try again.',
    }))

    expect(markup).toContain('role="alert"')
    expect(markup).toContain('Unable to sign in')
    expect(markup).toContain('Please check your details and try again.')
    expect(markup).toContain('aria-label="Dismiss notification"')
    expect(markup).toContain('ps-toast__icon')
    expect(markup).not.toContain('ps-toast__brand')
  })
})
