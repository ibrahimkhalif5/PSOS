import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

const faqItems = [
  {
    question: 'What is ParentSOS?',
    answer: 'ParentSOS helps families manage household details, optionally connect Google services, and view events from calendars they select. Automatic email understanding, deadline detection, and scheduled summaries are not active yet.',
  },
  {
    question: 'How do I create a ParentSOS account?',
    answer: 'Create an account with your first name, email, and a password; last name is optional. Confirm you are at least 18 and accept the Terms and Privacy Policy. You must verify your email before signing in.',
  },
  {
    question: 'Can both parents use the same household?',
    answer: 'Yes. The household owner can invite one co-parent to share the household. The invited person must accept using the invited email address and have a verified ParentSOS email.',
  },
  {
    question: 'How do I invite a co-parent?',
    answer: 'Open Family in your account and send an invitation to their email address. They can sign in or create an account, verify that email, and accept the invitation. An owner can have one active invitation or co-parent connection at a time.',
  },
  {
    question: 'Can I connect my Google Calendar?',
    answer: 'Yes, connecting Google Calendar is optional. You choose which calendars ParentSOS can read. Creating or updating timed events requires separate Google permission and your confirmation.',
  },
  {
    question: 'Is connecting Gmail or Google Calendar compulsory?',
    answer: 'No. Both connections are optional. Gmail currently supports read-only discovery and selection of senders and labels; automatic email processing is not active.',
  },
  {
    question: 'What happens when I disconnect a Google account?',
    answer: 'ParentSOS removes its saved connection and stops accessing that account. Disconnecting does not delete events from your Google Calendar.',
  },
  {
    question: 'Can I manage my household members?',
    answer: 'Yes. In Family, you can add, edit, or remove household member details such as name, nickname, relationship, and school.',
  },
  {
    question: 'Can I delete my ParentSOS account?',
    answer: 'Account Settings provides account-deletion choices. A co-parent must leave the household first; an owner can request household deletion after other adults leave. Review the confirmation carefully because deletion cannot be undone.',
  },
  {
    question: 'Is my family information private?',
    answer: 'Review the Privacy Policy for details. Google connections are optional, and Calendar access is limited to calendars you select. No online service is completely secure.',
  },
]

export function FrequentlyAskedQuestions() {
  const [openIndex, setOpenIndex] = useState(null)
  const [faqExpanded, setFaqExpanded] = useState(false)

  return <section className="home-faq-section" id="faq" aria-labelledby="home-faq-title">
    <div className="container">
      <header className="home-faq-heading">
        <p className="home-eyebrow">GOOD TO KNOW</p>
        <h2 id="home-faq-title">Frequently asked <span>questions.</span></h2>
        <p>Clear answers about getting started and what ParentSOS can do today.</p>
        <button
          className="home-faq-toggle"
          type="button"
          aria-expanded={faqExpanded}
          aria-controls="home-faq-list"
          onClick={() => {
            setFaqExpanded((current) => !current)
            setOpenIndex(null)
          }}
        >
          <span>{faqExpanded ? 'Hide questions' : `Browse all ${faqItems.length} questions`}</span>
          <ChevronDown size={17} aria-hidden="true" />
        </button>
      </header>
      <div className="home-faq-list" id="home-faq-list" hidden={!faqExpanded}>
        {faqItems.map(({ question, answer }, index) => {
          const isOpen = openIndex === index
          const questionId = `home-faq-question-${index + 1}`
          const answerId = `home-faq-answer-${index + 1}`

          return <article className={`home-faq-item${isOpen ? ' is-open' : ''}`} key={question}>
            <h3>
              <button
                className="home-faq-question"
                id={questionId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={answerId}
                onClick={() => setOpenIndex((current) => current === index ? null : index)}
              >
                <span>{question}</span>
                <ChevronDown size={20} aria-hidden="true" />
              </button>
            </h3>
            <div className={`home-faq-answer${isOpen ? ' is-open' : ''}`} id={answerId} role="region" aria-labelledby={questionId} aria-hidden={!isOpen}>
              <div className="home-faq-answer-inner"><p>{answer}</p></div>
            </div>
          </article>
        })}
      </div>
    </div>
  </section>
}
