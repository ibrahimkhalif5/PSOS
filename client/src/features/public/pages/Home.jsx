// Homepage
import { ClosingBanner } from '../components/ClosingBanner'
import { FrequentlyAskedQuestions } from '../components/FrequentlyAskedQuestions'
import { Features, FounderStory, Hero, HowItWorks } from '../components/PublicSections'
import './Home.css'

export default function Home() {
  return (
    <div className="public-page home-page">
      {/* Top of page */}
      <Hero />
      {/* How it works */}
      <HowItWorks />
      {/* Features */}
      <Features />
      {/* Our story */}
      <FounderStory />
      {/* Questions */}
      <FrequentlyAskedQuestions />
      {/* Bottom banner */}
      <ClosingBanner
        title="So you can have more peace of mind."
        text="Connect what you already use. You can skip anything and add it later."
        photo="/assets/parentsos-family-2.png"
      />
    </div>
  )
}
