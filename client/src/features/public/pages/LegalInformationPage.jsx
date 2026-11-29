import { Link } from 'react-router-dom'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import { PrivacyPolicyContent } from '../../../components/legal/PrivacyPolicyContent'

export function LegalInformationPage({ type }) {
  const isPrivacy = type === 'privacy'
  const title = isPrivacy ? 'Privacy Policy' : 'Terms of Service'
  return <section className="legal-page"><div className="container legal-copy">{isPrivacy && <Link to="/register" className="button privacy-return-button"><ArrowLeft size={16} /> Return to registration</Link>}<p className="eyebrow">ParentSOS legal information</p><h1>{title}</h1>{isPrivacy ? <PrivacyPolicyContent /> : <><p>The ParentSOS Terms of Service are being prepared and have not yet been approved for production use.</p><div className="legal-box"><ShieldCheck size={20} /><span>Registration requires a separate Privacy Policy acknowledgement; that acknowledgement is not a substitute for Terms of Service or consent to optional integrations.</span></div></>}<p><Link to="/register">Return to registration</Link></p></div></section>
}
