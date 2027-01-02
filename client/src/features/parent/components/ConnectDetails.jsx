// What ParentsOS can access
import { CircleCheck } from 'lucide-react'

export function ConnectDetails({ details }) {
  if (!details) return null
  return (
    <div className="connect-details">
      <h3>What ParentsOS does</h3>
      <ul className="connect-features">
        {details.features.map(([name, text]) => (
          <li key={name}>
            <CircleCheck size={19} aria-hidden="true" />
            <div>
              <b>{name}</b>
              <span>{text}</span>
            </div>
          </li>
        ))}
      </ul>
      <section>
        <h3>Your privacy matters</h3>
        <ul className="connect-privacy">
          {details.privacy.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}
