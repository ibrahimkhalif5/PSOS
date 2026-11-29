import { Button } from '../../../components/common/Button'
import './About.css'

const aboutSections = [
  {
    heading: 'Our story',
    content: 'ParentSOS began with my own family. As a working parent, I had every app and calendar I could need, but nothing that connected it all or thought ahead for us. So I built it.',
  },
  {
    heading: 'What it does',
    content: 'ParentSOS reads your school emails, activity updates and calendar invites, plus anything you add from texts or chats. It pulls out the dates, deadlines and fees, flags conflicts, and sends you a clear plan for the week.',
  },
  {
    heading: 'Made in Canada',
    content: 'Built in Canada for Canadian families, and designed to comply with Canadian privacy law.',
  },
]

export default function About() {
  return <div className="about-page">
    <div className="about-content">
      <h1>Family life, finally in one place.</h1>

      <figure className="about-family-image">
        <img
          src="/assets/parentsos-family-1.png"
          alt="Parents sharing an everyday moment at home with their young child"
        />
      </figure>

      <div className="about-sections">
        {aboutSections.map(({ heading, content }) => <section className="about-content-block" key={heading}>
          <h2>{heading}</h2>
          <p>{content}</p>
        </section>)}
      </div>

      <div className="about-signup">
        <Button href="/get-started">Sign up for ParentSOS →</Button>
      </div>
    </div>
  </div>
}
