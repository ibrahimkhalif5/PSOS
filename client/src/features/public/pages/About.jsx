// About page
import { Bell, Link2, UsersRound } from 'lucide-react'
import { ClosingBanner } from '../components/ClosingBanner'
import './About.css'

const whatItDoes = [
  { icon: Link2, tone: 'teal', text: 'Connects the email and calendars you already use' },
  {
    icon: UsersRound,
    tone: 'yellow',
    text: 'Finds what matters for everyone in your family',
  },
  { icon: Bell, tone: 'terracotta', text: 'Gives you a heads-up before it’s urgent' },
]

export default function About() {
  return (
    <div className="public-page about-page">
      {/* Our story */}
      <section className="about-top public-top">
        <div className="container">
          <h1>Family life, with less to carry.</h1>
          <div className="about-intro">
            <img
              src="/assets/parentsos-family-1.png"
              alt="A family sharing an everyday moment together at home"
              width="762"
              height="545"
            />
            <figure className="public-glass about-quote">
              <h2>Our story</h2>
              <blockquote>
                “ParentsOS began with my own family. As a working parent, I had every app
                and calendar I could need, but nothing that connected it all or thought
                ahead for us. So I built it.”
              </blockquote>
              <figcaption>
                Lynnette Visaya<span>Founder and mom of three</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>
      {/* What it does */}
      <section className="about-what">
        <div className="container about-what-grid">
          <header>
            <h2>What it does</h2>
            <p>
              You choose what to connect anytime, and nothing changes on your calendar
              until you confirm.
            </p>
          </header>
          <ul>
            {whatItDoes.map(({ icon: Icon, tone, text }) => (
              <li key={text}>
                <span className={`example-icon is-${tone}`}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </section>
      {/* Legal-compliance claims are intentionally omitted pending verification. */}
      <ClosingBanner
        title="Made in Canada, for families in Canada."
        photo="/assets/parentsos-family-3.png"
      />
    </div>
  )
}
