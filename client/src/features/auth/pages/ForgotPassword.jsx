import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'
export default function ForgotPassword() {
  const location = useLocation()
  const [email, setEmail] = useState(() => typeof location.state?.email === 'string' ? location.state.email : '')

  return (
      <ParentAuthCard eyebrow="Account help" title="Forgot your password?" description="Password recovery isn’t available yet.">
      <form className="parent-auth-form" onSubmit={(event) => event.preventDefault()}>
        <label>Email address<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required /></label>
        <button className="button parent-submit" type="submit" disabled>Send reset link <ArrowRight size={16} /></button>
      </form>
      <p className="parent-auth-switch"><Link to="/login">Back to Sign In</Link></p>
    </ParentAuthCard>
  )
}
