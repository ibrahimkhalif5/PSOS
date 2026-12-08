import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PrivacyPolicyContent } from '../../../components/legal/PrivacyPolicyContent'
import { TermsOfUseContent } from '../../../components/legal/TermsOfUseContent'
import { getContextualBackLabel, getSafeInternalLocation } from '../../../services/navigationContext'

export function LegalInformationPage({ type }) {
  const isPrivacy = type === 'privacy'
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const queryReturnTo = searchParams.get('returnTo')
  const returnTo = getSafeInternalLocation(location.state?.returnTo || queryReturnTo, '/')
  const returnState = location.state?.returnState
  const returnLabel = getContextualBackLabel(returnTo)
  const returnLink = <Link to={returnTo} state={returnState}>{returnLabel}</Link>
  return (
    <section className="legal-page">
      <div className="container legal-copy">
        <Link to={returnTo} state={returnState} className="button privacy-return-button"><ArrowLeft size={16} /> {returnLabel}</Link>
        {isPrivacy ? <PrivacyPolicyContent /> : <TermsOfUseContent />}
        <p className="legal-return-link">{returnLink}</p>
      </div>
    </section>
  )
}
