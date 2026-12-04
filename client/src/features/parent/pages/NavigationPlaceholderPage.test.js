import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClipboardCheck, Files } from 'lucide-react'
import NavigationPlaceholderPage from './NavigationPlaceholderPage'

describe('NavigationPlaceholderPage', () => {
  it('states that Action Center content is not available instead of showing fake items', () => {
    const markup = renderToStaticMarkup(createElement(NavigationPlaceholderPage, {
      icon: ClipboardCheck,
      title: 'Action Center',
      description: 'A place for family follow-ups.',
      unavailableMessage: 'No action items or notifications are currently provided here.',
    }))

    expect(markup).toContain('Action Center')
    expect(markup).toContain('No action items or notifications are currently provided here.')
    expect(markup).not.toContain('<button')
  })

  it('states that document storage is not available instead of simulating files', () => {
    const markup = renderToStaticMarkup(createElement(NavigationPlaceholderPage, {
      icon: Files,
      title: 'Documents & Forms',
      description: 'A place for family documents and forms.',
      unavailableMessage: 'Document storage and uploads are not currently available. No files are displayed here.',
    }))

    expect(markup).toContain('Document storage and uploads are not currently available.')
    expect(markup).toContain('No files are displayed here.')
    expect(markup).not.toContain('sample')
  })
})
