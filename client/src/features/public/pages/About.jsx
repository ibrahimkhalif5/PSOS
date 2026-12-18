import { Button } from '../../../components/common/Button'
import './About.css'

const aboutSections = [
  {
    heading: 'Our story',
    content: 'ParentSOS began with my own family. As a working parent, I had every app and calendar I could need, but nothing that connected it all or thought ahead for us. So I built it.',
  },
  {
    heading: 'What it does',
    content: 'Today, ParentSOS lets you manage household members, optionally connect Gmail and Google Calendar, select calendars, and view upcoming events. Calendar reading is separate from optional event-write access; timed events change only after you authorize Google and confirm the action. Automatic email understanding, deadline detection and scheduled family summaries are not active yet.',
  },
  {
    heading: 'Made in Canada',
    content: 'Made in Canada, for families in Canada.',
  },
]

export default function About() {
  return <div className="about-page">
    <div className="about-content">
      <p className="about-eyebrow">ABOUT PARENTSOS</p>
      <h1>Family life, with less to carry.</h1>

      <figure className="about-family-image">
        <img
          src="/assets/parentsos-family-1.png"
          alt="A family sharing an everyday moment together at home"
        />
      </figure>

      <div className="about-sections">
        {aboutSections.map(({ heading, content }) => <section className="about-content-block" key={heading}>
          <h2>{heading}</h2>
          <p>{content}</p>
        </section>)}
      </div>

      <div className="about-signup">
        <Button href="/register">Let's get started</Button>
      </div>
      {/* Legal-compliance claims are intentionally omitted pending verification. */}
    </div>
  </div>
}
