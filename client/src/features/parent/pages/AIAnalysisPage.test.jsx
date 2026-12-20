import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import AIAnalysisPage from './AIAnalysisPage'

describe('AIAnalysisPage', () => {
  it('states that document AI is unavailable without inventing files or results', () => {
    const markup = renderToStaticMarkup(createElement(
      MemoryRouter,
      null,
      createElement(AIAnalysisPage),
    ))

    expect(markup).toContain('<h1>AI Analysis</h1>')
    expect(markup).toContain('NOT AVAILABLE YET')
    expect(markup).toContain('Document upload, secure storage, and text extraction are not available')
    expect(markup).toContain('cannot analyze documents or show analysis results')
    expect(markup).toContain('a protected analysis endpoint, and a configured AI provider')
    expect(markup).not.toContain('<input')
    expect(markup).not.toContain('Risk level')
    expect(markup).not.toContain('Document 1')
    expect(markup).not.toContain('Analyzing')
  })
})
