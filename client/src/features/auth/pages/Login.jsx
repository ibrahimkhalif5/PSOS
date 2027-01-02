// Admin sign in
import { Logo } from '../../../components/common/Logo'
import { LoginForm } from '../components/LoginForm'
import { Link } from 'react-router-dom'

export default function Login() {
  return (
    <section className="auth-page">
      <div className="auth-card">
        <Logo />
        <p className="eyebrow">Admin access</p>
        <h1>Welcome back.</h1>
        <p>Administrator sign-in isn’t available yet.</p>
        <LoginForm />
        <p className="admin-parent-link">
          Looking for your family account? <Link to="/login">Parent sign in</Link>
        </p>
      </div>
    </section>
  )
}
