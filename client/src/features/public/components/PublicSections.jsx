import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  Link2,
  Mail,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { Button } from '../../../components/common/Button'

const HeroReelAnimation = lazy(() => import('./HeroReelAnimation'))

export function Hero() {
  return <section className="home-hero">
    <div className="container home-hero-grid">
      <div className="home-hero-copy">
        <p className="home-eyebrow">YOUR FAMILY'S ASSISTANT, THINKING AHEAD LIKE A PARENT</p>
        <h1>Less mental load.<br /><span>More family time.</span></h1>
        <p className="home-hero-lead">ParentSOS is being built to bring school emails, activity updates, appointments and family schedules together, helping you spot what needs attention before it becomes another last-minute task.</p>
        <div className="home-hero-actions"><Button href="/register" icon>Let's get started</Button></div>
      </div>

      <div className="hero-media-column">
        <div className="hero-media-frame">
          <Suspense fallback={<div className="hero-reel-animation hero-reel-loading" role="img" aria-label="Illustrative ParentSOS family-week preview loading. This is not live account data."><img className="hero-reel-background" src="/assets/parentsos-family-4.png" alt="" loading="eager" decoding="async" fetchPriority="high" /></div>}>
            <HeroReelAnimation />
          </Suspense>
        </div>
      </div>
    </div>
  </section>
}

export function DividerBand() {
  return <section className="home-divider-band"><div className="container"><p>WHAT MATTERS THIS WEEK, CURATED FOR YOU.</p></div></section>
}

const steps = [
  {
    icon: Link2,
    number: '01',
    title: 'Connect what you already use.',
    detail: 'Optional connections',
    copy: 'Choose whether to connect your Gmail or Google Calendar account.',
  },
  {
    icon: CalendarDays,
    number: '02',
    title: 'Find what matters.',
    detail: 'Selected calendars',
    copy: 'View upcoming events from selected calendars. Optional Google permission lets you create and update timed events.',
  },
  {
    icon: Clock3,
    number: '03',
    title: 'A heads-up, not just a reminder.',
    detail: 'Preferences, not delivery',
    copy: 'You can save daily or weekly summary preferences; scheduled summaries are not active yet.',
  },
]

export function HowItWorks() {
  return <section className="how-it-works" id="how-it-works">
    <div className="container">
      <div className="how-heading">
        <p className="home-eyebrow">HOW IT WORKS</p>
        <h2>From scattered details to a calmer family week.</h2>
        <p>Choose what to connect, view events from calendars you select, and manage household members in one place. Automatic email understanding and scheduled summaries are not active yet.</p>
      </div>
      <div className="how-stages">
        {steps.map(({ icon: Icon, number, title, detail, copy }) => <article className="how-stage" key={number}>
          <div className="stage-visual">
            <div className="stage-visual-top"><span>{number}</span><small>FAMILY PLAN</small></div>
            <span className="stage-visual-icon"><Icon size={22} aria-hidden="true" /></span>
            <b>{detail}</b>
            <p>{copy}</p>
          </div>
          <div className="stage-copy"><span className="stage-index">{number}</span><h3>{title}</h3></div>
        </article>)}
      </div>
    </div>
  </section>
}

export function ProductDemo() {
  return <section className="product-demo-section">
    <div className="container product-demo-grid">
      <div className="product-demo-copy">
        <p className="home-eyebrow">A CALMER FAMILY WEEK</p>
        <h2>Good morning.<br /><span>Your family, in sync.</span></h2>
        <p>Here’s an illustrative look at a family-week summary. The information shown is sample content, not live account data.</p>
      </div>
      <div className="product-demo-visual">
        <div className="product-phone" aria-label="Illustrative ParentSOS phone mockup">
          <div className="phone-speaker" aria-hidden="true" />
          <div className="phone-status"><span>9:41</span><span>•••</span></div>
          <p className="phone-greeting">Good morning.<b>Your family, in sync.</b></p>
          <div className="phone-week-label">YOUR WEEK, AT A GLANCE</div>
          <article className="permission-suggestion">
            <span className="suggestion-kicker"><FileText size={13} aria-hidden="true" /> ILLUSTRATIVE SUGGESTION</span>
            <h3>Permission form</h3>
            <p>Due Friday</p>
            <span className="review-before-action">Review before taking action</span>
          </article>
          <div className="phone-summary-row"><CalendarDays size={16} aria-hidden="true" /><span><b>Upcoming family event</b><small>From a calendar you selected</small></span></div>
        </div>
      </div>
    </div>
  </section>
}

const features = [
  {
    icon: CalendarDays,
    title: 'Thinks ahead for the whole family.',
    copy: 'View upcoming events from calendars you select. Automatic family planning is not active yet.',
  },
  {
    icon: ShieldCheck,
    title: "You're always in control.",
    copy: 'Connections are optional. Event changes need separate Google permission and your confirmation.',
  },
  {
    icon: UsersRound,
    title: 'Updates for every family member.',
    copy: 'Manage household member details. Automatic updates from connected email are not active yet.',
  },
  {
    icon: FileText,
    title: 'Deadlines and fees, flagged early.',
    copy: 'Automatic deadline and fee detection is not active yet.',
    status: 'PLANNED',
  },
]

export function Benefits() {
  return <section className="benefits-section">
    <div className="container">
      <div className="benefits-heading">
        <p className="home-eyebrow">WHAT YOU GET EACH WEEK.</p>
        <h2>Less time digging through inboxes. More confidence about what's coming up.</h2>
        <p>Some features are still in development. Examples on this page are illustrative, not live account activity.</p>
      </div>
      <div className="benefit-grid">
        {features.map(({ icon: Icon, title, copy, status }) => <article className="benefit-card" key={title}>
          <span className="benefit-icon"><Icon size={20} strokeWidth={1.8} aria-hidden="true" /></span>
          {status && <span className="benefit-status">{status}</span>}
          <h3>{title}</h3>
          <p>{copy}</p>
        </article>)}
      </div>
    </div>
  </section>
}

const carouselCards = [
  {
    icon: Link2,
    eyebrow: 'OPTIONAL CONNECTIONS',
    title: steps[0].title,
    copy: steps[0].copy,
    artwork: 'connections',
  },
  {
    icon: CalendarDays,
    eyebrow: 'SELECTED CALENDARS',
    title: steps[1].title,
    copy: steps[1].copy,
    artwork: 'calendar',
  },
  {
    icon: Clock3,
    eyebrow: 'PREFERENCES ONLY',
    title: steps[2].title,
    copy: steps[2].copy,
    artwork: 'preferences',
  },
  {
    icon: CalendarDays,
    eyebrow: 'ILLUSTRATIVE FAMILY WEEK',
    title: 'Your family, in sync.',
    copy: 'Here’s an illustrative look at a family-week summary. The information shown is sample content, not live account data.',
    artwork: 'family-week',
  },
  {
    icon: CalendarDays,
    eyebrow: 'AUTOMATIC PLANNING NOT ACTIVE',
    title: features[0].title,
    copy: features[0].copy,
    artwork: 'planning',
  },
  {
    icon: ShieldCheck,
    eyebrow: 'YOUR CHOICE, YOUR CONTROL',
    title: features[1].title,
    copy: features[1].copy,
    artwork: 'control',
  },
  {
    icon: UsersRound,
    eyebrow: 'HOUSEHOLD DETAILS',
    title: features[2].title,
    copy: features[2].copy,
    artwork: 'members',
  },
  {
    icon: FileText,
    eyebrow: 'PLANNED',
    title: features[3].title,
    copy: features[3].copy,
    artwork: 'deadlines',
    status: 'PLANNED',
  },
]

const carouselCloneCount = 3

function CarouselCardArtwork({ type }) {
  if (type === 'family-week') {
    return <div className="carousel-card-artwork carousel-card-artwork--family-week" aria-hidden="true">
      <div className="product-phone">
        <div className="phone-speaker" />
        <div className="phone-status"><span>9:41</span><span>•••</span></div>
        <p className="phone-greeting">Good morning.<b>Your family, in sync.</b></p>
        <div className="phone-week-label">YOUR WEEK, AT A GLANCE</div>
        <article className="permission-suggestion">
          <span className="suggestion-kicker"><FileText size={13} /> ILLUSTRATIVE SUGGESTION</span>
          <h4>Permission form</h4>
          <p>Due Friday</p>
          <span className="review-before-action">Review before taking action</span>
        </article>
        <div className="phone-summary-row"><CalendarDays size={16} /><span><b>Upcoming family event</b><small>From a calendar you selected</small></span></div>
      </div>
    </div>
  }

  if (type === 'calendar') {
    return <div className="carousel-card-artwork carousel-card-artwork--calendar" aria-hidden="true">
      <div className="artwork-calendar">
        <div className="artwork-window-bar"><i /><i /><i /><span>YOUR SELECTED CALENDARS</span></div>
        <div className="artwork-week"><b>MON <span>12</span></b><b>TUE <span>13</span></b><b className="is-today">WED <span>14</span></b><b>THU <span>15</span></b><b>FRI <span>16</span></b></div>
        <div className="artwork-event artwork-event--teal"><CalendarDays size={17} /><span><b>Family event</b><small>From a calendar you selected</small></span></div>
        <div className="artwork-event artwork-event--gold"><Clock3 size={17} /><span><b>Soccer practice</b><small>Saturday · 10:30 AM</small></span></div>
      </div>
    </div>
  }

  if (type === 'preferences') {
    return <div className="carousel-card-artwork carousel-card-artwork--preferences" aria-hidden="true">
      <div className="artwork-preference-card">
        <span className="artwork-preference-icon"><Clock3 size={20} /></span>
        <div><small>SUMMARY PREFERENCE</small><b>Weekly overview</b></div>
        <span className="artwork-preference-toggle"><i /></span>
      </div>
      <div className="artwork-preference-note"><CheckCircle2 size={18} /><span>Preference saved<br /><small>Scheduled summaries are not active yet.</small></span></div>
    </div>
  }

  if (type === 'control') {
    return <div className="carousel-card-artwork carousel-card-artwork--control" aria-hidden="true">
      <div className="artwork-review-card">
        <span className="artwork-review-icon"><ShieldCheck size={23} /></span>
        <div><small>EVENT CHANGE</small><b>Review before updating</b></div>
        <span className="artwork-check"><Check size={17} /></span>
        <p>Separate Google permission and your confirmation are needed.</p>
      </div>
    </div>
  }

  if (type === 'members') {
    return <div className="carousel-card-artwork carousel-card-artwork--members" aria-hidden="true">
      <div className="artwork-family-card">
        <div className="artwork-family-heading"><UsersRound size={18} /><b>Household members</b></div>
        <div className="artwork-member-row"><span className="artwork-avatar artwork-avatar--parent">P</span><span><b>Parent</b><small>Member details</small></span><CheckCircle2 size={17} /></div>
        <div className="artwork-member-row"><span className="artwork-avatar artwork-avatar--child">F</span><span><b>Family member</b><small>Member details</small></span><CheckCircle2 size={17} /></div>
      </div>
    </div>
  }

  if (type === 'deadlines') {
    return <div className="carousel-card-artwork carousel-card-artwork--deadlines" aria-hidden="true">
      <div className="artwork-deadline-card">
        <span className="artwork-deadline-icon"><FileText size={23} /></span>
        <div><small>EXAMPLE DOCUMENT</small><b>Permission form</b><span>Due Friday</span></div>
        <span className="artwork-planned-pill">PLANNED</span>
        <p>Automatic deadline and fee detection is not active yet.</p>
      </div>
    </div>
  }

  if (type === 'planning') {
    return <div className="carousel-card-artwork carousel-card-artwork--planning" aria-hidden="true">
      <div className="artwork-planning-card">
        <div className="artwork-planning-heading"><CalendarDays size={19} /><b>Your week, at a glance</b></div>
        <div className="artwork-planning-row"><span className="artwork-dot artwork-dot--teal" /><span><b>Upcoming family event</b><small>From a selected calendar</small></span></div>
        <div className="artwork-planning-row"><span className="artwork-dot artwork-dot--gold" /><span><b>Soccer practice</b><small>Saturday · 10:30 AM</small></span></div>
        <small className="artwork-planning-note">Automatic family planning is not active yet.</small>
      </div>
    </div>
  }

  return <div className="carousel-card-artwork carousel-card-artwork--connections" aria-hidden="true">
    <div className="artwork-connection-card">
      <div className="artwork-connection-heading"><Link2 size={19} /><b>Optional account connections</b></div>
      <div className="artwork-connection-row"><span className="artwork-service-icon artwork-service-icon--mail"><Mail size={18} /></span><span><b>Gmail</b><small>Connect if you choose</small></span><span className="artwork-optional-badge">OPTIONAL</span></div>
      <div className="artwork-connection-row"><span className="artwork-service-icon artwork-service-icon--calendar"><CalendarDays size={18} /></span><span><b>Google Calendar</b><small>Choose calendars to view</small></span><span className="artwork-optional-badge">OPTIONAL</span></div>
    </div>
  </div>
}

function carouselIndex(index, length) {
  return ((index % length) + length) % length
}

export function FeatureCarousel() {
  const [activeIndex, setActiveIndex] = useState(carouselCloneCount)
  const [cardStride, setCardStride] = useState(0)
  const [isResetting, setIsResetting] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [isFocused, setIsFocused] = useState(false)
  const [isInteractionPaused, setIsInteractionPaused] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ))
  const trackRef = useRef(null)
  const touchStartX = useRef(null)
  const interactionTimer = useRef(null)
  const cardCount = carouselCards.length
  const activeSlide = carouselIndex(activeIndex - carouselCloneCount, cardCount)
  const isPaused = isHovered || isFocused || isInteractionPaused || prefersReducedMotion

  useEffect(() => {
    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mediaQuery) return undefined

    const updatePreference = (event) => setPrefersReducedMotion(event.matches)
    mediaQuery.addEventListener?.('change', updatePreference)
    return () => mediaQuery.removeEventListener?.('change', updatePreference)
  }, [])

  useEffect(() => {
    const track = trackRef.current
    if (!track) return undefined

    const updateStride = () => {
      const card = track.querySelector('.carousel-feature-card')
      if (!card) return
      const gap = Number.parseFloat(window.getComputedStyle(track).columnGap) || 0
      const nextStride = card.getBoundingClientRect().width + gap
      setCardStride((current) => (Math.abs(current - nextStride) > 0.5 ? nextStride : current))
    }

    updateStride()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateStride)
    observer?.observe(track)
    window.addEventListener('resize', updateStride)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', updateStride)
    }
  }, [])

  useEffect(() => {
    if (isPaused) return undefined
    const timer = window.setInterval(() => setActiveIndex((current) => current + 1), 2000)
    return () => window.clearInterval(timer)
  }, [isPaused])

  useEffect(() => () => {
    if (interactionTimer.current) window.clearTimeout(interactionTimer.current)
  }, [])

  const pauseForInteraction = () => {
    setIsInteractionPaused(true)
    if (interactionTimer.current) window.clearTimeout(interactionTimer.current)
    interactionTimer.current = window.setTimeout(() => setIsInteractionPaused(false), 4000)
  }

  const moveBy = (amount) => {
    pauseForInteraction()
    setIsResetting(false)
    setActiveIndex((current) => {
      const nextIndex = current + amount
      if (prefersReducedMotion && (nextIndex >= carouselCloneCount + cardCount || nextIndex < carouselCloneCount)) {
        return carouselCloneCount + carouselIndex(nextIndex - carouselCloneCount, cardCount)
      }
      return nextIndex
    })
  }

  const moveToSlide = (index) => {
    pauseForInteraction()
    setIsResetting(false)
    setActiveIndex(carouselCloneCount + index)
  }

  const handleTransitionEnd = (event) => {
    if (event.target !== trackRef.current || event.propertyName !== 'transform') return
    if (activeIndex >= carouselCloneCount + cardCount || activeIndex < carouselCloneCount) {
      const nextIndex = carouselCloneCount + carouselIndex(activeIndex - carouselCloneCount, cardCount)
      setIsResetting(true)
      setActiveIndex(nextIndex)
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => setIsResetting(false)))
    }
  }

  const handleTouchStart = (event) => {
    touchStartX.current = event.touches[0]?.clientX ?? null
    pauseForInteraction()
  }

  const handleTouchEnd = (event) => {
    const endX = event.changedTouches[0]?.clientX
    if (touchStartX.current === null || endX === undefined) return
    const distance = endX - touchStartX.current
    if (Math.abs(distance) > 45) moveBy(distance < 0 ? 1 : -1)
    touchStartX.current = null
  }

  const handleBlur = (event) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false)
  }

  const cardsWithClones = [
    ...carouselCards.slice(-carouselCloneCount).map((card, index) => ({ ...card, originalIndex: cardCount - carouselCloneCount + index, isClone: true })),
    ...carouselCards.map((card, index) => ({ ...card, originalIndex: index, isClone: false })),
    ...carouselCards.slice(0, carouselCloneCount).map((card, index) => ({ ...card, originalIndex: index, isClone: true })),
  ]

  return <section className="feature-carousel-section" aria-label="Explore ParentSOS features">
    <div className="container">
      <header className="feature-carousel-heading">
        <p className="home-eyebrow">A LITTLE MORE ROOM TO BREATHE</p>
        <h2>One family week. <span>Less to hold in your head.</span></h2>
        <p>Explore how ParentSOS brings selected family details into clearer view. Examples are illustrative, and planned features are labelled. Automatic email understanding and scheduled summaries are not active yet.</p>
      </header>

      <div
        className="feature-carousel"
        role="region"
        aria-roledescription="carousel"
        aria-label="ParentSOS family features"
        aria-live="off"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onFocusCapture={() => setIsFocused(true)}
        onBlurCapture={handleBlur}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div className="feature-carousel-viewport">
          <div
            ref={trackRef}
            className={`feature-carousel-track${isResetting ? ' is-resetting' : ''}`}
            onTransitionEnd={handleTransitionEnd}
            style={{ transform: `translate3d(-${activeIndex * cardStride}px, 0, 0)` }}
          >
            {cardsWithClones.map(({ icon: Icon, eyebrow, title, copy, artwork, status, originalIndex, isClone }, trackIndex) => <article
              className={`carousel-feature-card carousel-feature-card--${artwork}`}
              role="group"
              aria-roledescription="slide"
              aria-label={`${originalIndex + 1} of ${cardCount}: ${title}`}
              aria-hidden={isClone}
              key={`${isClone ? 'clone' : 'card'}-${trackIndex}-${title}`}
            >
              <span className="carousel-feature-icon"><Icon size={29} strokeWidth={1.8} aria-hidden="true" /></span>
              <span className="carousel-feature-eyebrow">{eyebrow}</span>
              {status && <span className="carousel-feature-status">{status}</span>}
              <h3>{title}</h3>
              <p>{copy}</p>
              <CarouselCardArtwork type={artwork} />
            </article>)}
          </div>
        </div>

        <div className="feature-carousel-controls">
          <button className="carousel-arrow" type="button" aria-label="Previous feature" onClick={() => moveBy(-1)}>
            <ArrowLeft size={20} aria-hidden="true" />
          </button>
          <div className="carousel-pagination" aria-label="Choose a feature">
            {carouselCards.map(({ title }, index) => <button
              className={`carousel-dot${activeSlide === index ? ' is-active' : ''}`}
              type="button"
              key={title}
              aria-label={`Go to feature ${index + 1}: ${title}`}
              aria-current={activeSlide === index ? 'true' : undefined}
              onClick={() => moveToSlide(index)}
            />)}
          </div>
          <button className="carousel-arrow" type="button" aria-label="Next feature" onClick={() => moveBy(1)}>
            <ArrowRight size={20} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </section>
}

const founderQuote = 'ParentSOS began with my own family. As a working parent, I had every app and calendar I could need, but nothing that connected it all or thought ahead for us. So I built it.'

export function FounderStory() {
  return <section className="founder-section">
    <div className="container founder-content">
      <p className="home-eyebrow">MADE FOR FAMILY LIFE</p>
      <h2>Helps carry the load of family life, so you don't do it alone.</h2>
      <blockquote>“{founderQuote}”</blockquote>
      <p className="founder-attribution">Lynnette Visaya <span>Founder and mom of three</span></p>
      <p className="made-in-canada">Made in Canada, for families in Canada.</p>
      <Button href="/register" icon>Let's get started</Button>
      {/* Legal-compliance claims are intentionally omitted pending verification. */}
    </div>
  </section>
}
