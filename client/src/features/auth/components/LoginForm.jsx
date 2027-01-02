// Login form
import { EyeOff, ArrowRight } from 'lucide-react'

export function LoginForm() {
  return (
    <form className="login-form" onSubmit={(event) => event.preventDefault()} noValidate>
      <label>
        Email or username
        <input autoComplete="username" disabled />
      </label>
      <label>
        Password
        <div className="password-field">
          <input type="password" autoComplete="current-password" disabled />
          <button type="button" aria-label="Show password" disabled>
            <EyeOff size={17} />
          </button>
        </div>
      </label>
      <div className="login-options">
        <label className="checkbox-label">
          <input type="checkbox" disabled /> Remember me
        </label>
        <span>Password recovery unavailable</span>
      </div>
      <button className="button login-submit" type="submit" disabled>
        Admin sign-in unavailable <ArrowRight size={16} />
      </button>
    </form>
  )
}
