import { Benefits, DividerBand, FounderStory, Hero, HowItWorks, ProductDemo } from '../components/PublicSections'
import './Home.css'

export default function Home() {
  return <div className="home-page"><Hero /><DividerBand /><HowItWorks /><ProductDemo /><Benefits /><FounderStory /></div>
}
