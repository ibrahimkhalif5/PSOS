import { useEffect, useState } from 'react'
import { CalendarDays, Clock3, FileText, Mail, UsersRound } from 'lucide-react'
import { heroReelStoryBeats } from './HeroReelTimeline'

const demoNotifications = [
  { icon: Mail, source: 'School email', title: 'School trip announcement', style: 'school' },
  { icon: UsersRound, source: 'School app', title: 'Picture day is Thursday', style: 'school-app' },
  { icon: CalendarDays, source: 'Team app', title: 'Soccer practice moved', style: 'activity' },
  { icon: CalendarDays, source: 'Calendar invite', title: 'Library books due', style: 'calendar' },
  { icon: Mail, source: 'Family reminder', title: 'Sign reading log', style: 'reminder' },
  { icon: CalendarDays, source: 'Appointment', title: 'Appointment reminder', style: 'appointment' },
  { icon: FileText, source: 'Dance studio', title: 'Costume fee due', style: 'fee' },
  { icon: Clock3, source: 'School email', title: 'Early pickup Friday', style: 'school' },
  { icon: UsersRound, source: 'Activity update', title: 'Extra rehearsal added', style: 'activity' },
  { icon: FileText, source: 'School form', title: 'Return permission form', style: 'reminder' },
  { icon: CalendarDays, source: 'Calendar invite', title: 'Parent-teacher meeting', style: 'calendar' },
  { icon: FileText, source: 'School reminder', title: 'Payment deadline', style: 'fee' },
  { icon: Mail, source: 'School email', title: 'Assembly moved to Friday', style: 'school' },
  { icon: UsersRound, source: 'Sports update', title: 'Game time changed', style: 'activity' },
  { icon: Clock3, source: 'Family reminder', title: 'Bring sports gear', style: 'reminder' },
  { icon: Mail, source: 'School email', title: 'Field trip details', style: 'school' },
  { icon: CalendarDays, source: 'Appointment', title: 'Clinic time updated', style: 'appointment' },
  { icon: FileText, source: 'School form', title: 'Return activity waiver', style: 'fee' },
  { icon: UsersRound, source: 'Team update', title: 'Practice location changed', style: 'activity' },
  { icon: Mail, source: 'School email', title: 'Class celebration details', style: 'school' },
]

export default function HeroReelAnimation() {
  const [beatIndex, setBeatIndex] = useState(0)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => (
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ))

  useEffect(() => {
    if (!window.matchMedia) return undefined
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = (event) => setPrefersReducedMotion(event.matches)
    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  useEffect(() => {
    if (prefersReducedMotion) return undefined
    const timeout = window.setTimeout(
      () => setBeatIndex((current) => (current + 1) % heroReelStoryBeats.length),
      heroReelStoryBeats[beatIndex].duration,
    )
    return () => window.clearTimeout(timeout)
  }, [beatIndex, prefersReducedMotion])

  const organizedBeatIndex = heroReelStoryBeats.findIndex(({ scene }) => scene === 'organized')
  const beat = heroReelStoryBeats[prefersReducedMotion ? organizedBeatIndex : beatIndex]
  const summaryCount = '45 updates → 4 things need you'

  return <div
    className="hero-reel-animation"
    data-scene={beat.scene}
    data-notifications={beat.notifications}
    role="img"
    aria-label="Illustrative ParentSOS story: a calm family moment, scattered fictional notifications, an overload transition, then an organized family-week summary. Demo data only."
  >
    <img className="hero-reel-background" src="/assets/parentsos-family-4.png" alt="" loading="eager" decoding="async" fetchPriority="high" />
    <div className="hero-reel-warm-wash" aria-hidden="true" />
    {beat.count && <span className="hero-reel-alert-count" aria-hidden="true">{beat.count}</span>}

    <div className="hero-reel-notifications" aria-hidden="true">
      {demoNotifications.map(({ icon: Icon, source, title, style }, index) => <article className={`hero-reel-notification notification-${style} notice-${index + 1}`} key={`${style}-${index}`}>
        <span className="hero-reel-notification-icon"><Icon size={15} /></span>
        <span><small>{source}</small><b>{title}</b></span>
        <i />
      </article>)}
    </div>

    <div className="hero-reel-brand-transition" aria-hidden="true">
      <span className="logo-wordmark hero-reel-transition-wordmark"><span>Parent</span><strong>s</strong><b>o</b><i>s</i><small><u /><u /><u /></small></span>
    </div>

    <div className="hero-reel-weekly-card" aria-hidden="true">
      <header className="hero-reel-card-header">
        <span className="logo-wordmark hero-reel-logo-wordmark"><span>Parent</span><strong>s</strong><b>o</b><i>s</i><small><u /><u /><u /></small></span>
        <span className="hero-reel-card-title"><small>Your family week</small></span>
        <span className="hero-reel-week-tag">THIS WEEK</span>
      </header>
      <div className="hero-reel-overview-title"><b>Your week, at a glance</b><small>{summaryCount}</small></div>
      <div className="hero-reel-summary-line"><CalendarDays size={15} /><span><b>Family event</b><small>From a selected calendar</small></span></div>
      <div className="hero-reel-summary-line hero-reel-deadline"><FileText size={15} /><span><b>Permission form</b><small>Due Friday · review suggestion</small></span><span className="hero-reel-review">REVIEW</span></div>
      <div className="hero-reel-summary-line"><UsersRound size={15} /><span><b>Soccer practice</b><small>Saturday · 10:30 AM</small></span></div>
      <div className="hero-reel-summary-line"><Clock3 size={15} /><span><b>Costume fee</b><small>Example deadline · check details</small></span></div>
      <div className="hero-reel-card-note">Review each item before taking action</div>
    </div>

    <div className="hero-reel-crash" aria-hidden="true" />
    <div className="hero-reel-ending" aria-hidden="true">
      <span className="logo-wordmark hero-reel-ending-wordmark"><span>Parent</span><strong>s</strong><b>o</b><i>s</i><small><u /><u /><u /></small></span>
      <b>Less mental load.<br />More family time.</b>
    </div>
  </div>
}
