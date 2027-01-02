// AI Analysis (not available yet)
import { Sparkles } from 'lucide-react'
import NavigationPlaceholderPage from './NavigationPlaceholderPage'

export default function AIAnalysisPage() {
  return (
    <NavigationPlaceholderPage
      icon={Sparkles}
      title="AI Analysis"
      description="AI-assisted document analysis is not available in this version."
      unavailableMessage="Text extraction is not available, so ParentsOS cannot analyze documents or show analysis results. No files or sample results are provided."
      nextStep="Real analysis requires a secure document-ingestion pipeline, text extraction, a protected analysis endpoint, and a configured AI provider."
    />
  )
}
