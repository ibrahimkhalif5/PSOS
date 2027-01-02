// Banner at the bottom of public pages
import { Button } from '../../../components/common/Button'

export function ClosingBanner({ title, text, photo }) {
  return (
    <section className="closing-banner-section">
      <div className="container closing-banner">
        <img src={photo} alt="" loading="lazy" decoding="async" />
        <div>
          <h2>{title}</h2>
          {text && <p>{text}</p>}
          <Button href="/register" icon>Let's get started</Button>
        </div>
      </div>
    </section>
  )
}
