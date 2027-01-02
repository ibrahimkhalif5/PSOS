import { existsSync, readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import HeroReelAnimation from './HeroReelAnimation'
import { LOOP, MSGS, SOURCE, STATIC_T, SUGGEST, SUGGEST_COUNT, WEEK } from './HeroReelTimeline'

const elementSource = readFileSync(new URL('./heroReelElement.js', import.meta.url), 'utf8')

describe('HeroReelAnimation', () => {
  it('renders the supplied reel with its photo and a description that says it is an example', () => {
    const markup = renderToStaticMarkup(createElement(HeroReelAnimation))

    expect(markup).toContain('<parentsos-hero-reel')
    expect(markup).toContain('photo="/assets/parentsos-family-4.png"')
    expect(markup).toContain('role="img"')
    expect(markup).toContain('Example animation, not live account data')
    expect(markup).not.toContain('<video')
    expect(markup).not.toContain('<button')
  })

  it('keeps the week and the four suggestions from the supplied reel', () => {
    expect(LOOP).toBe(19)
    expect(STATIC_T).toBeLessThan(LOOP)
    expect(MSGS).toHaveLength(16)
    expect(WEEK.map(([, title]) => title)).toEqual(['School trip', 'Permission form', 'Soccer practice', 'Costume fee'])
    expect(SOURCE.title).toContain('School trip')
    expect(SUGGEST.map(([, , when]) => when)).toEqual(['By Wednesday', 'Night before', 'Day of trip'])
    expect(SUGGEST_COUNT).toBe(4)
  })

  it('loads its logo from files that exist in this website', () => {
    const assets = [...elementSource.matchAll(/"(\/assets\/[^"]+)"/g)].map(([, path]) => path)

    expect(assets).toHaveLength(2)
    assets.forEach((path) => expect(existsSync(new URL(`../../../../public${path}`, import.meta.url))).toBe(true))
    expect(elementSource).not.toContain('https://')
  })
})
