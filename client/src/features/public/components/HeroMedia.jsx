// Homepage photo and animation
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ExampleRow } from './ExampleRow'
import { exampleWeek } from '../services/exampleFamily'

const HeroReelAnimation = lazy(() => import('./HeroReelAnimation'))

const FIRST_REST = 5000
const REST = 8000

// Shows the photo with the finished summary, plays Lynnette's reel once, then rests on the summary again.
export function HeroMedia() {
  const holder = useRef(null)
  const [resting, setResting] = useState(true)

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    let restUntil = Date.now() + FIRST_REST
    let lastTime = 0
    const timer = window.setInterval(() => {
      const reel = holder.current?.querySelector('parentsos-hero-reel')
      if (!reel?.seek) return
      if (restUntil) {
        reel.pause()
        if (Date.now() < restUntil) return
        restUntil = 0
        lastTime = 0
        reel.seek(0)
        reel.play()
        setResting(false)
      } else if (reel.time < lastTime) {
        restUntil = Date.now() + REST
        reel.pause()
        setResting(true)
      } else lastTime = reel.time
    }, 150)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className={`hero-media ${resting ? 'is-resting' : ''}`} ref={holder}>
      <div className="hero-media-frame">
        <Suspense fallback={null}>
          <HeroReelAnimation />
        </Suspense>
        <img
          className="hero-media-photo"
          src="/assets/parentsos-family-4.png"
          alt=""
          decoding="async"
          fetchPriority="high"
        />
      </div>
      <div className="public-glass hero-summary" aria-hidden="true">
        <b className="hero-summary-title">Good morning.</b>
        <span className="hero-summary-count">47 updates. 4 things need you.</span>
        <div className="hero-summary-grid">
          {exampleWeek.map((item) => (
            <ExampleRow key={item.title} {...item} />
          ))}
        </div>
      </div>
    </div>
  )
}
