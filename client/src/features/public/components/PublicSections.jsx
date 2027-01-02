// Homepage sections
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CalendarDays,
  Check,
  FileText,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { Button } from '../../../components/common/Button'
import { steps } from '../services/exampleFamily'
import { ExampleRow } from './ExampleRow'
import { HeroMedia } from './HeroMedia'

// Top of homepage
export function Hero() {
  return (
    <section className="home-hero public-top">
      <div className="container home-hero-grid">
        <div className="home-hero-copy">
          <p className="home-eyebrow">THINKING AHEAD, LIKE A PARENT DOES.</p>
          <h1>Let us take on some of the mental load.</h1>
          <p className="home-hero-subhead">So you can have more peace of mind.</p>
          <p className="home-hero-lead">
            ParentsOS reads the school emails, activity updates, appointment reminders and
            calendar invites already in your inbox. It tells you what needs your
            attention, like a form that’s due, your own checkup, schedules that clash or
            when to leave, and it updates your calendar once you confirm.
          </p>
          <div className="home-hero-actions">
            <Button href="/register" icon>Let's get started</Button>
            <a className="public-link" href="#how-it-works">See how it works</a>
          </div>
          <p className="home-hero-promise">
            <ShieldCheck size={20} aria-hidden="true" />
            Nothing changes on your calendar until you confirm.
          </p>
        </div>
        <HeroMedia />
      </div>
    </section>
  )
}

// How it works
export function HowItWorks() {
  return (
    <section className="home-steps" id="how-it-works">
      <div className="container">
        <header className="home-steps-heading">
          <h2>
            Bring everything into a <em>parent’s point of view.</em>
          </h2>
          <p>
            ParentsOS connects the email and calendars you already use, finds what matters
            for everyone in your family and gives you a heads-up before it’s urgent.
          </p>
        </header>
        <ol>
          {steps.map(({ title, tone, examples }, index) => (
            <li className={`home-step is-${tone}`} key={title}>
              <span className="home-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <h3>{title}</h3>
              <div className="public-glass home-step-example" aria-hidden="true">
                {examples.map((item) => (
                  <ExampleRow key={item.title} {...item} />
                ))}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

// Features
export function Features() {
  return (
    <section className="home-features">
      <div className="container">
        <h2>
          Less digging through inboxes. <em>More confidence about what’s coming.</em>
        </h2>
        <div className="home-features-grid">
          <article className="public-glass">
            <h3>Thinks ahead for the whole family.</h3>
            <p>
              ParentsOS looks across school, activities and appointments for everyone at
              home, and spots clashes, travel time and what’s coming next.
            </p>
            <div className="home-feature-example is-pair" aria-hidden="true">
              <ExampleRow
                icon={CalendarDays}
                tone="olive"
                title="Soccer practice"
                detail="Saturday, 10:30 AM"
              />
              <ExampleRow
                icon={CalendarDays}
                tone="teal"
                title="Dentist"
                detail="Saturday, 10:45 AM"
              />
              <div className="home-feature-warning">
                <TriangleAlert size={20} />
                Heads-up: soccer and the dentist clash on Saturday.
              </div>
            </div>
          </article>
          <article className="home-feature-control">
            <h3>You’re always in control.</h3>
            <p>
              You choose what to connect anytime. Nothing changes on your calendar until
              you confirm.
            </p>
            <div className="home-feature-example home-feature-confirm" aria-hidden="true">
              <ExampleRow
                icon={CalendarDays}
                tone="yellow"
                title="Add “School trip”?"
                detail="Thursday, 9:00 AM"
              />
              <div className="home-feature-choices">
                <span>
                  <Check size={18} />
                  Yes, add it
                </span>
                <span>Not now</span>
              </div>
            </div>
          </article>
          <article className="public-glass">
            <h3>Updates for every family member.</h3>
            <p>
              From the kids’ field trips to your own checkup, each update is matched to
              the right person.
            </p>
            <div className="home-feature-example is-pair" aria-hidden="true">
              <ExampleRow
                initial="Y"
                tone="teal"
                title="You"
                detail="Checkup, Tuesday 2:00 PM"
              />
              <ExampleRow
                initial="T"
                tone="yellow"
                title="Treva"
                detail="Field trip, Thursday"
              />
            </div>
          </article>
          <article className="public-glass">
            <h3>Deadlines and fees, flagged early.</h3>
            <p>
              Forms, payments and sign-up dates show up in your summary and on your
              calendar, with time to act.
            </p>
            <div className="home-feature-example" aria-hidden="true">
              <ExampleRow
                icon={FileText}
                tone="terracotta"
                title="Permission form"
                detail="Due Friday, $15 fee"
              />
            </div>
          </article>
        </div>
      </div>
    </section>
  )
}

// Our story
export function FounderStory() {
  return (
    <section className="founder-section">
      <div className="container founder-grid">
        <img
          src="/assets/parentsos-family-3.png"
          alt="A father helping his daughter put on her school backpack"
          width="795"
          height="530"
          loading="lazy"
          decoding="async"
        />
        <div>
          <h2>Helps carry the load of family life, so you don't do it alone.</h2>
          <p>Built by a parent, for parents.</p>
          <Link className="public-link" to="/about">
            Read our story <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
