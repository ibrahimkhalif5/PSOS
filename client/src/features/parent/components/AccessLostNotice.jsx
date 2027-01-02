// Warning: account needs reconnecting
import { Link } from 'react-router-dom'
import { CalendarX2, MailWarning } from 'lucide-react'

const icons = { gmail: MailWarning, calendar: CalendarX2 }

export function AccessLostNotice({ notices }) {
  if (!notices.length) return null
  return (
    <div className="access-lost-list" role="alert">
      {notices.map(({ id, name, title, effect }) => {
        const Icon = icons[id]
        return (
          <div className="access-lost" key={id}>
            <span className="access-lost-icon">
              <Icon size={22} aria-hidden="true" />
            </span>
            <div>
              <b>{title}</b>
              <p>{effect}</p>
            </div>
            <Link
              className="button small-parent-button"
              to="/parent/accounts"
              state={{ connect: id }}
              aria-label={`Reconnect ${name}`}
            >
              Reconnect
            </Link>
          </div>
        )
      })}
    </div>
  )
}
