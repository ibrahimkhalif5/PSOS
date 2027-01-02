// Link to the Privacy Policy
import { Link, useLocation } from 'react-router-dom'

export function PrivacyPolicyLink({ onClick }) {
  const location = useLocation()
  return onClick ? (
    <button className="legal-policy-inline-button" type="button" onClick={onClick}>
      Privacy Policy
    </button>
  ) : (
    <Link
      to={{ pathname: '/privacy-policy', search: location.search }}
      state={location.state}
    >
      Privacy Policy
    </Link>
  )
}
