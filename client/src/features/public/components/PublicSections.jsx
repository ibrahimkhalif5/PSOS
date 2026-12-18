import { lazy, Suspense } from 'react'
import {
  CalendarDays,
  Clock3,
  FileText,
  Link2,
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
        <Suspense fallback={<div className="hero-reel-animation hero-reel-loading" role="img" aria-label="Illustrative ParentSOS family-week preview loading. This is not live account data."><img className="hero-reel-background" src="/assets/parentsos-family-4.png" alt="" loading="eager" decoding="async" fetchPriority="high" /></div>}>
          <HeroReelAnimation />
        </Suspense>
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
