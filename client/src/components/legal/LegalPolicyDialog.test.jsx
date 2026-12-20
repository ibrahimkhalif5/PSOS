import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { LegalPolicyDialog, LegalPolicyTrigger } from './LegalPolicyDialog'
import { closeLegalPolicyOnBackdrop, closeLegalPolicyOnEscape } from './legalPolicyDialogEvents'
import { PrivacyPolicyContent } from './PrivacyPolicyContent'
import { TermsOfUseContent } from './TermsOfUseContent'

function renderInRouter(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

function articleText(markup) {
  const article = markup.slice(markup.indexOf('<article'), markup.indexOf('</article>') + '</article>'.length)
  return article.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim()
}

describe('authenticated legal policy dialog', () => {
  it('renders the complete existing Privacy Policy in an accessible, scrollable dialog', () => {
    const policy = renderInRouter(createElement(PrivacyPolicyContent))
    const dialog = renderInRouter(createElement(LegalPolicyDialog, {
      policyType: 'privacy',
      onClose: vi.fn(),
      onPolicyTypeChange: vi.fn(),
      triggerRef: { current: null },
    }))

    expect(dialog).toContain('<dialog')
    expect(dialog).toContain('aria-modal="true"')
    expect(dialog).toContain('aria-labelledby="legal-policy-dialog-title"')
    expect(dialog).toContain('id="legal-policy-dialog-title">Privacy Policy</h2>')
    expect(dialog).toContain('aria-label="Privacy Policy text"')
    expect(dialog).toContain('Privacy contact: Lynnette Visaya')
    expect(articleText(dialog)).toBe(articleText(policy))
  })

  it('renders the complete existing Terms of Use without navigating for its Privacy Policy links', () => {
    const source = renderInRouter(createElement(TermsOfUseContent))
    const changePolicy = vi.fn()
    const dialog = renderInRouter(createElement(LegalPolicyDialog, {
      policyType: 'terms',
      onClose: vi.fn(),
      onPolicyTypeChange: changePolicy,
      triggerRef: { current: null },
    }))

    expect(dialog).toContain('id="legal-policy-dialog-title">Terms of Use</h2>')
    expect(dialog).toContain('11. Governing law, changes and contact')
    expect(dialog).toContain('email us at')
    expect(dialog).toContain('contact@parentsos.ai')
    expect(dialog).toContain('class="legal-policy-inline-button"')
    expect(articleText(dialog)).toBe(articleText(source))
    expect(dialog).not.toContain('href="/privacy-policy"')
  })

  it.each([
    ['privacy', 'Privacy Policy'],
    ['terms', 'Terms of Service'],
  ])('renders %s launch controls as non-navigating dialog buttons', (policyType, label) => {
    const onOpen = vi.fn()
    const trigger = { focus: vi.fn() }
    const button = LegalPolicyTrigger({ policyType, onOpen, children: label })

    expect(button.type).toBe('button')
    expect(button.props['aria-haspopup']).toBe('dialog')
    expect(button.props.children).toBe(label)
    button.props.onClick({ currentTarget: trigger })
    expect(onOpen).toHaveBeenCalledWith(policyType, trigger)
  })

  it('prevents native Escape dismissal and asks the owner to close the controlled dialog', () => {
    const event = { preventDefault: vi.fn() }
    const onClose = vi.fn()

    closeLegalPolicyOnEscape(event, onClose)

    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('closes on a backdrop click but not when content inside the dialog is clicked', () => {
    const dialog = {}
    const onClose = vi.fn()

    expect(closeLegalPolicyOnBackdrop({ target: {} }, dialog, onClose)).toBe(false)
    expect(onClose).not.toHaveBeenCalled()
    expect(closeLegalPolicyOnBackdrop({ target: dialog }, dialog, onClose)).toBe(true)
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('renders no open modal until a policy trigger is selected', () => {
    const markup = renderInRouter(createElement(LegalPolicyDialog, {
      policyType: null,
      onClose: vi.fn(),
      onPolicyTypeChange: vi.fn(),
      triggerRef: { current: null },
    }))

    expect(markup).toBe('')
  })
})
