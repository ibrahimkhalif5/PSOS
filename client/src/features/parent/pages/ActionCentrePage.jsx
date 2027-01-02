// Action Centre
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bus,
  CalendarDays,
  CalendarX2,
  Check,
  CreditCard,
  FileText,
  Sparkles,
  Stethoscope,
} from 'lucide-react'
import './ActionCentrePage.css'

// Example family, the same week as the homepage reel. It shows how this page will look once
// ParentsOS can find these items in a family's own email and calendars.
const groups = [
  {
    id: 'attention',
    title: 'Needs your attention',
    items: [
      {
        id: 'form',
        icon: FileText,
        title: 'Sign the permission form',
        detail: 'School trip to the Nature Centre',
        who: 'Treva',
        due: 'Due Wednesday',
        from: 'Email from Greenwood Elementary',
        action: 'Mark as done',
      },
      {
        id: 'clash',
        icon: CalendarX2,
        title: 'Two things at the same time',
        detail: 'Soccer practice and the dentist, Saturday at 10:30 AM',
        who: 'Treva',
        due: 'Saturday',
        from: 'Family calendar',
        action: 'Mark as sorted',
      },
      {
        id: 'fee',
        icon: CreditCard,
        title: 'Pay the costume fee',
        detail: 'Dance studio, winter show',
        who: 'Sara',
        due: 'Due Dec 1',
        from: 'Email from Dance Studio',
        action: 'Mark as paid',
      },
    ],
  },
  {
    id: 'suggested',
    title: 'ParentsOS suggests',
    items: [
      {
        id: 'pack',
        icon: Bus,
        title: 'Pack for the school trip',
        detail: 'Lunch, water, rain jacket and sneakers',
        who: 'Treva',
        due: 'Wednesday night',
        from: 'School trip',
        action: 'Add to calendar',
      },
      {
        id: 'leave',
        icon: CalendarDays,
        title: 'Leave home by 8:20 AM',
        detail: 'The bus leaves school at 9:00 AM',
        who: 'Treva',
        due: 'Thursday',
        from: 'School trip',
        action: 'Add to calendar',
      },
      {
        id: 'checkup',
        icon: Stethoscope,
        title: 'Book your own checkup',
        detail: 'Your last one was a year ago',
        who: 'You',
        due: 'This month',
        from: 'Email from your clinic',
        action: 'Mark as done',
      },
    ],
  },
]

const people = ['Everyone', 'You', 'Treva', 'Sara']

export default function ActionCentrePage() {
  const [person, setPerson] = useState('Everyone')
  const [doneIds, setDoneIds] = useState([])
  const isShown = (item) => person === 'Everyone' || item.who === person
  const toggle = (id) =>
    setDoneIds((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  const nothingShown = !groups.some(({ items }) => items.some(isShown))

  return (
    <div className="parent-subpage action-centre">
      <div className="parent-page-heading">
        <div>
          <h1>Action Centre</h1>
          <p>Everything that needs your attention, for the whole family, in one place.</p>
        </div>
      </div>
      <p className="action-centre-note">
        <Sparkles size={17} aria-hidden="true" />
        <span>
          This is an example family, so you can see how your Action Centre will look.{' '}
          <Link to="/parent/dashboard">Go to your dashboard</Link>
        </span>
      </p>
      <div className="action-centre-people" role="group" aria-label="Show items for">
        {people.map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={person === name}
            onClick={() => setPerson(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {groups.map(({ id, title, items }) => {
        const shown = items.filter(isShown)
        if (!shown.length) return null
        const left = shown.filter((item) => !doneIds.includes(item.id)).length
        return (
          <section
            className="parent-panel action-centre-group"
            key={id}
            aria-labelledby={`action-centre-${id}`}
          >
            <h2 id={`action-centre-${id}`}>
              {title} <span>{left ? `${left} left` : 'All done'}</span>
            </h2>
            <ul>
              {shown.map(({ icon: Icon, ...item }) => {
                const done = doneIds.includes(item.id)
                return (
                  <li className={done ? 'is-done' : ''} key={item.id}>
                    <span className={`action-centre-icon is-${id}`}>
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <div className="action-centre-copy">
                      <b>{item.title}</b>
                      <p>{item.detail}</p>
                      <small>
                        {item.who} · {item.from}
                      </small>
                    </div>
                    <span className="action-centre-due">{item.due}</span>
                    <button
                      className="account-action"
                      type="button"
                      aria-pressed={done}
                      aria-label={`${item.action}: ${item.title}`}
                      onClick={() => toggle(item.id)}
                    >
                      {done ? (
                        <>
                          <Check size={15} aria-hidden="true" /> Done
                        </>
                      ) : (
                        item.action
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      {nothingShown && (
        <p className="parent-inline-notice" role="status">
          Nothing needs attention for {person} right now.
        </p>
      )}
    </div>
  )
}
