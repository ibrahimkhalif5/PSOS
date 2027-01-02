// Privacy Policy and Terms of Use
import { useLocation, useSearchParams } from 'react-router-dom'
import {
  Ban,
  Check,
  Eye,
  FileText,
  Handshake,
  Link2,
  LockKeyhole,
  Mail,
  MessageCircle,
  MonitorSmartphone,
  RefreshCw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserRound,
  UsersRound,
  Wallet,
} from 'lucide-react'
import { PrivacyPolicyLink } from '../../../components/legal/PrivacyPolicyLink'
import { privacySections } from '../../../components/legal/privacySections'
import { getTermsSections } from '../../../components/legal/termsSections'
import {
  getContextualBackLabel,
  getSafeInternalLocation,
} from '../../../services/navigationContext'
import { LegalDocument } from './LegalDocument'

const termsSections = getTermsSections(<PrivacyPolicyLink />)
const documents = {
  privacy: {
    heading: 'ParentsOS Privacy Policy',
    name: 'Privacy Policy',
    sections: privacySections,
    sectionIds: privacySections.map(({ id }) => id),
    icons: [
      UserRound,
      FileText,
      SlidersHorizontal,
      Eye,
      Link2,
      LockKeyhole,
      Check,
      Mail,
      RefreshCw,
      MessageCircle,
    ],
    listIcons: [
      [UserRound, 'teal'],
      [UsersRound, 'yellow'],
      [Link2, 'terracotta'],
      [MessageCircle, 'olive'],
      [MonitorSmartphone, 'teal'],
    ],
  },
  terms: {
    heading: 'Terms of Use',
    name: 'Terms of Use',
    sections: termsSections,
    sectionIds: termsSections.map(({ id }) => id),
    icons: [
      Handshake,
      UserRound,
      Sparkles,
      Link2,
      Ban,
      Wallet,
      UsersRound,
      FileText,
      Trash2,
      ShieldCheck,
      Scale,
    ],
  },
}

export function LegalInformationPage({ type }) {
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const returnTo = getSafeInternalLocation(
    location.state?.returnTo || searchParams.get('returnTo'),
    '/',
  )

  // The key starts a fresh page when a visitor goes from one document to the other.
  return (
    <LegalDocument
      key={type}
      {...documents[type === 'privacy' ? 'privacy' : 'terms']}
      returnTo={returnTo}
      returnState={location.state?.returnState}
      returnLabel={getContextualBackLabel(returnTo)}
    />
  )
}
