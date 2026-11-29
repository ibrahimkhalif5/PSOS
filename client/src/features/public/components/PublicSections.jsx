import { useEffect, useState } from 'react'
import {
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FileText,
  Heart,
  Inbox,
  Mail,
  ShieldCheck,
  Sparkles,
  UsersRound,
} from 'lucide-react'
import { Button } from '../../../components/common/Button'

const familyPhotos = [
  { src: '/assets/parentsos-family-1.png', alt: 'A family sharing a relaxed moment together at home' },
  { src: '/assets/parentsos-family-2.png', alt: 'Parents looking at a phone together while caring for their baby' },
  { src: '/assets/parentsos-family-3.png', alt: 'A parent and child spending time together at home' },
  { src: '/assets/parentsos-family-4.png', alt: 'A mother and daughter using a laptop together' },
]

const familyCaptions = [
  'School updates and family notes, easier to keep up with',
  'Know which dates and details need your attention',
  'Keep activities and appointments in one family plan',
  'More time for the everyday moments',
]

export function Hero() {
  const [activeSlide, setActiveSlide] = useState(0)
  const [paused, setPaused] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => setPrefersReducedMotion(event.matches)
    mediaQuery.addEventListener('change', updatePreference)
    return () => mediaQuery.removeEventListener('change', updatePreference)
  }, [])

  useEffect(() => {
    if (paused || isHovered || prefersReducedMotion) return undefined
    const interval = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % familyPhotos.length)
    }, 5000)
    return () => window.clearInterval(interval)
  }, [paused, isHovered, prefersReducedMotion])

  useEffect(() => {
    if (!paused) return undefined
    const timeout = window.setTimeout(() => setPaused(false), 8000)
    return () => window.clearTimeout(timeout)
  }, [paused, activeSlide])

  const selectSlide = (index) => {
    setActiveSlide(index)
    setPaused(true)
  }

  const stepSlide = (amount) => {
    setActiveSlide((current) => (current + amount + familyPhotos.length) % familyPhotos.length)
    setPaused(true)
  }

  return (
    <section className="home-hero">
      <div className="container home-hero-grid">
        <div className="home-hero-copy">
          <p className="home-eyebrow"><span className="eyebrow-sparkle"><Sparkles size={14} /></span> Family organization, thoughtfully simplified</p>
          <h1>Less mental load.<br /><span>More family time.</span></h1>
          <p className="home-hero-lead">ParentSOS helps parents organize important school emails, announcements, activities, deadlines and appointments in one family plan. See what needs attention, stay ahead of important dates and spend less time trying to remember everything.</p>
          <div className="home-hero-actions">
            <Button href="/get-started" icon>Let's get organised</Button>
          </div>
          <div className="hero-reassurance"><span><CheckCircle2 size={17} /></span> A little more space for the moments that matter.</div>
        </div>

        <div
          className="family-carousel"
          aria-label="ParentSOS family moments"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => { setIsHovered(false); setPaused(false) }}
          onFocus={() => setPaused(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false)
          }}
        >
          <div className="carousel-photo-wrap">
            <img key={familyPhotos[activeSlide].src} className="carousel-photo" src={familyPhotos[activeSlide].src} alt={familyPhotos[activeSlide].alt} />
            <div className="photo-wash" />
            <div className="floating-notice email-notice">
              <span className="notice-icon"><Mail size={17} /></span>
              <span><b>New school email received</b><small>Greenwood Elementary · Just now</small></span>
              <span className="notice-dot" />
            </div>
            {activeSlide === 3 ? <div className="carousel-dashboard" aria-label="Weekly family dashboard preview">
              <div className="carousel-dashboard-heading"><span><CalendarDays size={13} /></span><b>Your week, at a glance</b><small>THIS WEEK</small></div>
              <div className="carousel-dashboard-row"><span className="carousel-dashboard-dot dot-teal" /><span><b>School trip</b><small>Thursday · 9:00 AM</small></span></div>
              <div className="carousel-dashboard-row"><span className="carousel-dashboard-dot dot-gold" /><span><b>Permission form</b><small>Due Friday</small></span><Bell size={12} /></div>
              <div className="carousel-dashboard-row"><span className="carousel-dashboard-dot dot-coral" /><span><b>Soccer practice</b><small>Saturday · 10:30 AM</small></span></div>
            </div> : <div className="floating-notice deadline-notice">
              <span className="deadline-icon"><CalendarDays size={17} /></span>
              <span><b>Permission form due</b><small>Friday · Ahmed's class</small></span>
              <Check size={16} className="deadline-check" />
            </div>}
            <div className="carousel-controls">
              <button className="carousel-arrow" type="button" aria-label="Previous family photo" onClick={() => stepSlide(-1)}><ArrowLeft size={17} /></button>
              <div className="carousel-dots" role="group" aria-label="Choose a family photo">
                {familyPhotos.map((photo, index) => <button key={photo.src} className={`carousel-dot ${index === activeSlide ? 'is-active' : ''}`} type="button" aria-label={`Show photo ${index + 1}`} aria-pressed={index === activeSlide} onClick={() => selectSlide(index)} />)}
              </div>
              <button className="carousel-arrow" type="button" aria-label="Next family photo" onClick={() => stepSlide(1)}><ArrowRight size={17} /></button>
            </div>
            <span className="carousel-caption"><Heart size={14} fill="currentColor" /> {familyCaptions[activeSlide]}</span>
          </div>
        </div>
      </div>
    </section>
  )
}

const benefits = [
  [Mail, 'SCHOOL & FAMILY UPDATES', 'Keep important announcements, messages and family information easier to find.'],
  [CalendarDays, 'A CLEARER FAMILY PLAN', 'See the activities, appointments and dates your household is planning around.'],
  [Sparkles, 'DEADLINES & REMINDERS', 'Bring forms, due dates and everyday family responsibilities into view.'],
  [ShieldCheck, 'PARENTS STAY IN CONTROL', 'Choose what matters to your family and what belongs in your plan.'],
]

export function HowItWorks() {
  const [decision, setDecision] = useState('pending')

  return (
    <section className="how-it-works" id="how-it-works">
      <div className="container">
        <div className="how-heading">
          <p className="home-eyebrow">A calmer way to keep up</p>
          <h2>From scattered details<br /><span>to a calmer family week.</span></h2>
          <p>ParentSOS is designed to help bring school updates, forms, activities and appointments into one family plan. Email and Google Calendar connections are planned; this preview shows the organized week we’re working toward.</p>
        </div>
        <div className="how-stages">
          <article className="how-stage">
            <div className="stage-visual connect-visual">
              <div className="mail-window">
                <div className="mock-window-bar"><span /><span /><span /><small>Family inbox</small><Inbox size={15} /></div>
                <div className="mail-toolbar"><Mail size={15} /><span>Primary</span><span className="mail-count">1 new</span></div>
                <div className="mail-preview"><span className="school-avatar">G</span><div><b>Greenwood Elementary</b><small>School Trip Announcement</small><p>Our Grade 4 class is going to the nature center…</p></div><small className="mail-time">9:41</small></div>
                <div className="incoming-email"><span className="incoming-icon"><Bell size={15} /></span><span><b>New email</b><small>School trip announcement</small></span></div>
              </div>
            </div>
            <div className="stage-copy"><span className="stage-index">01</span><div><h3>Updates come from everywhere</h3><p>School emails, announcements, forms and family plans can be hard to keep track of when they’re spread around.</p></div></div>
          </article>

          <div className="stage-connector" aria-hidden="true"><ArrowDownRight size={20} /></div>

          <article className="how-stage">
            <div className="stage-visual organize-visual">
              <div className="organize-panel">
                <div className="organize-header"><span className="organize-logo"><Sparkles size={16} /></span><div><b>ParentSOS</b><small>Family plan preview</small></div><span className="processing-pulse" /></div>
                <div className="source-email"><Mail size={15} /><span><b>School Trip Announcement</b><small>Greenwood Elementary</small></span><CheckCircle2 size={16} /></div>
                <p className="extracted-label">IMPORTANT DETAILS <span>4 found</span></p>
                <div className="detail-row detail-one"><CalendarDays size={15} /><span><small>School trip</small><b>December 4</b></span></div>
                <div className="detail-row detail-two"><FileText size={15} /><span><small>Permission form</small><b>Due Friday</b></span></div>
                <div className="detail-row detail-three"><Clock3 size={15} /><span><small>Payment deadline</small><b>November 28</b></span></div>
                <div className="detail-row detail-four"><UsersRound size={15} /><span><small>For</small><b>Ahmed · Grade 4</b></span></div>
              </div>
            </div>
            <div className="stage-copy"><span className="stage-index">02</span><div><h3>Bring details into one plan</h3><p>Important dates, deadlines and who they affect become easier to see together.</p></div></div>
          </article>

          <div className="stage-connector" aria-hidden="true"><ArrowDownRight size={20} /></div>

          <article className="how-stage">
            <div className="stage-visual confirm-visual">
              <div className="phone-frame">
                <div className="phone-speaker" />
                <div className="phone-status"><span>9:41</span><span>•••</span></div>
                <div className="phone-greeting"><small>Good morning</small><b>Your family, in sync.</b></div>
                <div className={`suggestion-card ${decision !== 'pending' ? 'decision-made' : ''}`}>
                  {decision === 'pending' ? <>
                    <span className="suggestion-kicker"><Sparkles size={13} /> A suggestion for you</span>
                    <b>Add school trip to family calendar?</b>
                    <p>Greenwood Elementary · Dec 4<br />Ahmed · Permission form due Friday</p>
                    <div className="suggestion-actions"><button type="button" className="confirm-button" onClick={() => setDecision('confirmed')}><Check size={14} /> Confirm</button><button type="button" className="dismiss-button" onClick={() => setDecision('dismissed')}>Dismiss</button></div>
                  </> : <>
                    <span className="suggestion-kicker"><CheckCircle2 size={14} /> {decision === 'confirmed' ? 'Added to your calendar' : 'Suggestion dismissed'}</span>
                    <b>{decision === 'confirmed' ? 'School trip · December 4' : 'You’re still in control'}</b>
                    <p>{decision === 'confirmed' ? 'Ahmed · Greenwood Elementary' : 'You can review this email again any time.'}</p>
                    <button type="button" className="undo-button" onClick={() => setDecision('pending')}>Undo</button>
                  </>}
                </div>
                <div className="mini-calendar"><div className="mini-calendar-title">THIS WEEK <span>›</span></div>{decision === 'confirmed' ? <div className="calendar-event confirmed-event"><span className="event-date">04</span><span><b>School trip</b><small>Ahmed · 9:00 AM</small></span><CheckCircle2 size={15} /></div> : <div className="calendar-empty">{decision === 'dismissed' ? 'Suggestion dismissed' : 'No new events added'}</div>}</div>
              </div>
            </div>
            <div className="stage-copy"><span className="stage-index">03</span><div><h3>Know what needs attention</h3><p>See this week’s activities, upcoming deadlines and family appointments at a glance.</p></div></div>
          </article>
        </div>
      </div>
    </section>
  )
}

export function Benefits() {
  return (
    <section className="benefits-section">
      <div className="container">
        <div className="benefits-heading"><div><p className="home-eyebrow">The details, taken care of</p><h2>More clarity for<br /><span>everyday family life.</span></h2></div><p>Less time searching for information. More confidence about what's coming up.</p></div>
        <div className="benefit-grid">
          {benefits.map(([Icon, title, copy], index) => <article className={`benefit-card benefit-${index + 1}`} key={title}><span className="benefit-icon"><Icon size={20} strokeWidth={1.8} /></span><h3>{title}</h3><p>{copy}</p></article>)}
        </div>
      </div>
    </section>
  )
}

export function Privacy() {
  return (
    <section className="privacy-section">
      <div className="container privacy-grid">
        <div className="privacy-badge"><ShieldCheck size={34} /><span>Privacy<br />and care</span></div>
        <div><p className="eyebrow">Built with families in mind</p><h2>Your family's information<br /><span>deserves care.</span></h2><p className="privacy-lead">ParentSOS is designed around privacy, transparency and parental control. You choose which accounts to connect and can review suggested actions before they are taken.</p></div>
      </div>
    </section>
  )
}

export function CTA() {
  return (
    <section className="home-cta">
      <div className="container home-cta-inner"><div><p className="home-eyebrow">A little more room to breathe</p><h2>Make more room<br /><span>for what matters.</span></h2><p>Let ParentSOS help organize your family's busy life, so you can spend less time keeping track and more time together.</p></div><Button href="/get-started" variant="light" icon>Let's get organised</Button><ArrowDownRight className="cta-decoration" size={78} strokeWidth={1} aria-hidden="true" /></div>
    </section>
  )
}
