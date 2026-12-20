import { DividerBand, FeatureCarousel, FounderStory, Hero } from '../components/PublicSections'
import { FrequentlyAskedQuestions } from '../components/FrequentlyAskedQuestions'
import './Home.css'

export default function Home() {
  return <div className="home-page"><Hero /><DividerBand /><FeatureCarousel /><FounderStory /><FrequentlyAskedQuestions /></div>
}
