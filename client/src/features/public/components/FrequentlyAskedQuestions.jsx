// Homepage questions
import { Link } from 'react-router-dom'
import { ArrowRight, Plus } from 'lucide-react'
import { faqCount, homeFaqItems } from '../services/faqItems'

// List of questions
export function QuestionList({ items, openFirst = false }) {
  return (
    <div className="question-list">
      {items.map(({ id, question, answer }, index) => (
        <details key={id} open={openFirst && index === 0}>
          <summary>
            <span>{question}</span>
            <Plus size={20} aria-hidden="true" />
          </summary>
          <p>{answer}</p>
        </details>
      ))}
    </div>
  )
}

// Homepage section
export function FrequentlyAskedQuestions() {
  return (
    <section className="home-faq" id="faq" aria-labelledby="home-faq-title">
      <div className="container home-faq-grid">
        <header>
          <h2 id="home-faq-title">Good to know</h2>
          <p>Clear answers about getting started with ParentsOS.</p>
          <Link className="public-link" to="/questions">
            See all {faqCount} questions <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </header>
        <QuestionList items={homeFaqItems} openFirst />
      </div>
    </section>
  )
}
