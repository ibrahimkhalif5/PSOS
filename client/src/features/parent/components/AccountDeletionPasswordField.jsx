import { requiresCurrentPassword } from '../services/accountDeletionReauthentication'

export function AccountDeletionPasswordField({
  registrationMethod,
  value,
  onChange,
  disabled,
}) {
  if (!requiresCurrentPassword(registrationMethod)) return null

  return <label className="settings-field">Current password <span>(required for email-and-password accounts)</span><input
    type="password"
    autoComplete="current-password"
    value={value}
    onChange={onChange}
    maxLength={1024}
    required
    disabled={disabled}
  /></label>
}
