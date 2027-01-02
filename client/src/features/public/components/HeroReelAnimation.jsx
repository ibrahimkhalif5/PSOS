// Homepage animation
import './heroReelElement'
import './HeroReelAnimation.css'

const reelDescription =
  'Example animation, not live account data: school emails, calendar and team app messages pile up over a family photo, melt into the ParentsOS logo, and become one organized family week. A school trip then turns into four suggestions: submit the permission form, review the lesson, pack the bag and leave home on time.'

export default function HeroReelAnimation() {
  return (
    <parentsos-hero-reel
      photo="/assets/parentsos-family-4.png"
      role="img"
      aria-label={reelDescription}
    ></parentsos-hero-reel>
  )
}
