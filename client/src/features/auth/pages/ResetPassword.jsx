import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { ParentAuthCard } from '../components/ParentAuthCard'

export default function ResetPassword() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  return (
    <ParentAuthCard eyebrow="Choose a new password" title="Reset your password." description="Password reset is not currently supported by the ParentSOS backend. This page will be ready when reset endpoints are available.">
      <form className="parent-auth-form" onSubmit={(event) => event.preventDefault()}>
        <label>New password<div className="parent-password-field"><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required /><button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div><small>At least 8 characters.</small></label>
        <label>Confirm new password<div className="parent-password-field"><input type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} maxLength={128} required /><button type="button" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'} onClick={() => setShowConfirmPassword((value) => !value)}>{showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        <p className="parent-form-message" role="status">Password reset is not available yet because the backend does not provide a password-reset API.</p>
        <button className="button parent-submit" type="submit" disabled>Reset Password <ArrowRight size={16} /></button>
      </form>
      <p className="parent-auth-switch"><Link to="/login">Back to Sign In</Link></p>
    </ParentAuthCard>
  )
}
