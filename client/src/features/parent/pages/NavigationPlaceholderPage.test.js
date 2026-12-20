import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { ClipboardCheck, Files } from 'lucide-react'
import NavigationPlaceholderPage from './NavigationPlaceholderPage'

function renderInRouter(element) {
  return renderToStaticMarkup(createElement(MemoryRouter, null, element))
}

describe('NavigationPlaceholderPage', () => {
  it('explains that shared family items are not available without showing fake actions', () => {
    const markup = renderInRouter(createElement(NavigationPlaceholderPage, {
      icon: ClipboardCheck,
      title: 'Action Center',
      description: 'Find and review documents, forms, flyers, and other items shared with your household.',
      unavailableMessage: 'This is where shared items will appear. Sharing and review actions are not available yet, so no items are shown.',
      nextStep: 'You can manage family members and co-parent invitations in Household.',
      nextStepTo: '/parent/family',
      nextStepLabel: 'Open Household',
    }))

    expect(markup).toContain('Action Center')
    expect(markup).toContain('NOT AVAILABLE YET')
    expect(markup).toContain('Sharing and review actions are not available yet')
    expect(markup).toContain('href="/parent/family"')
    expect(markup).toContain('Open Household')
    expect(markup).not.toContain('<button')
  })

  it('explains unavailable document storage and AI review without simulating files', () => {
    const markup = renderInRouter(createElement(NavigationPlaceholderPage, {
      icon: Files,
      title: 'Documents & Forms',
      description: 'View and manage your family’s documents and forms.',
      unavailableMessage: 'Uploads, storage, text extraction, and AI review are not available in this version. No files or analysis results are shown.',
    }))

    expect(markup).toContain('Uploads, storage, text extraction, and AI review are not available')
    expect(markup).toContain('No files or analysis results are shown.')
    expect(markup).not.toContain('sample')
    expect(markup).not.toContain('file input')
  })
})
