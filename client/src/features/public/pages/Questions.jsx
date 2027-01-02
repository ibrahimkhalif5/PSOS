// Questions page
import { Link2, LockKeyhole, Rocket, UsersRound } from 'lucide-react'
import { QuestionList } from '../components/FrequentlyAskedQuestions'
import { faqGroups } from '../services/faqItems'
import { useCurrentSection } from '../services/useCurrentSection'
import './Questions.css'

const groupIcons = {
  'getting-started': Rocket,
  household: UsersRound,
  connections: Link2,
  privacy: LockKeyhole,
}
const groupIds = faqGroups.map(({ id }) => id)

export default function Questions() {
  const [current, choose] = useCurrentSection(groupIds)

  return (
    <div className="public-page questions-page">
      {/* Title */}
      <section className="questions-top public-top">
        <div className="container">
          <h1>Frequently asked questions</h1>
          <p>Clear answers about getting started with ParentsOS.</p>
        </div>
      </section>
      <div className="container questions-grid">
        {/* Topics */}
        <nav className="public-glass questions-topics" aria-label="Question topics">
          {faqGroups.map(({ id, title }) => {
            const Icon = groupIcons[id]
            return (
              <a
                href={`#${id}`}
                key={id}
                aria-current={current === id ? 'true' : undefined}
                onClick={() => choose(id)}
              >
                <Icon size={20} aria-hidden="true" />
                {title}
              </a>
            )
          })}
        </nav>
        <div>
          {faqGroups.map(({ id, title, items }, index) => (
            <section
              className="questions-group"
              id={id}
              key={id}
              aria-labelledby={`${id}-title`}
            >
              <h2 id={`${id}-title`}>{title}</h2>
              <QuestionList items={items} openFirst={index === 0} />
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
