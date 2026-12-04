import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PrivacyPolicyContent } from '../../../components/legal/PrivacyPolicyContent'
import { TermsOfUseContent } from '../../../components/legal/TermsOfUseContent'

export function LegalInformationPage({ type }) {
  const isPrivacy = type === 'privacy'
  return (
    <section className="legal-page">
      <div className="container legal-copy">
        {isPrivacy && <Link to="/register" className="button privacy-return-button"><ArrowLeft size={16} /> Return to registration</Link>}
        {isPrivacy ? <PrivacyPolicyContent /> : <TermsOfUseContent />}
        <p><Link to="/register">Return to registration</Link></p>
      </div>
    </section>
  )
}
