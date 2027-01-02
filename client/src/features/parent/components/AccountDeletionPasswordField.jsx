// Password check for account deletion
import { requiresCurrentPassword } from '../services/accountDeletionReauthentication'

export function AccountDeletionPasswordField({
  registrationMethod,
  value,
  onChange,
  disabled,
}) {
  if (!requiresCurrentPassword(registrationMethod)) return null

  return (
    <label className="settings-field">
      Current password
      <input
        type="password"
        autoComplete="current-password"
        value={value}
        onChange={onChange}
        maxLength={1024}
        required
        disabled={disabled}
      />
    </label>
  )
}
