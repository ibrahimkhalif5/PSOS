import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import HeroReelAnimation from './HeroReelAnimation'
import { heroReelStoryBeats } from './HeroReelTimeline'

describe('HeroReelAnimation', () => {
  it('keeps the required family, arrival, overwhelm, crash, solution and ending order', () => {
    expect(heroReelStoryBeats.map(({ scene }) => scene)).toEqual([
      'calm',
      'arrival',
      'arrival',
      'arrival',
      'arrival',
      'arrival',
      'arrival',
      'arrival',
      'overwhelmed',
      'crash',
      'solution-intro',
      'organized',
      'ending',
    ])
    expect(heroReelStoryBeats.map(({ notifications }) => notifications)).toEqual([0, 1, 2, 3, 5, 8, 12, 16, 20, 20, 0, 0, 0])
    expect(heroReelStoryBeats.filter(({ scene }) => scene === 'arrival').map(({ count }) => count))
      .toEqual(['1', '2', '3', '5', '8', '13', '25'])
    const arrivalDurations = heroReelStoryBeats.filter(({ scene }) => scene === 'arrival').map(({ duration }) => duration)
    expect(arrivalDurations.every((duration, index) => index === 0 || arrivalDurations[index - 1] > duration)).toBe(true)
    expect(heroReelStoryBeats.find(({ scene }) => scene === 'overwhelmed')).toMatchObject({ notifications: 20, count: '45' })
    expect(heroReelStoryBeats.find(({ scene }) => scene === 'solution-intro').duration).toBeGreaterThanOrEqual(1800)
  })

  it('renders the fictional notification-to-weekly-summary sequence without a video or fake action controls', () => {
    const markup = renderToStaticMarkup(createElement(HeroReelAnimation))

    expect(markup).toContain('data-scene="calm"')
    expect(markup).not.toContain('FICTIONAL DEMO DATA')
    expect(markup).toContain('School trip announcement')
    expect(markup).toContain('Picture day is Thursday')
    expect(markup).toContain('Class celebration details')
    expect(markup).toContain('Appointment reminder')
    expect(markup).toContain('Your week, at a glance')
    expect(markup).toContain('Permission form')
    expect(markup).toContain('Less mental load.')
    expect(markup).not.toContain('Too much information')
    expect(markup).not.toContain('Too much to manage')
    expect(markup).not.toContain('<video')
    expect(markup).not.toContain('<button')
  })
})
