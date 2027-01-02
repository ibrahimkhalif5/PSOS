// Microsoft button
import { MicrosoftLogo } from '../../../components/common/MicrosoftLogo'
import { showInfo } from '../../../components/ui/notifications/toastService'

// The button is here for design review. Microsoft sign-in still needs its server part.
export function MicrosoftSignInButton({ disabled = false }) {
  return (
    <button
      className="parent-social-button parent-social-microsoft"
      type="button"
      disabled={disabled}
      onClick={() =>
        showInfo(
          'Microsoft sign-in is coming soon',
          'For now, please use Google or your email.',
          { id: 'microsoft-sign-in' },
        )
      }
    >
      <MicrosoftLogo />
      <span>Continue with Microsoft</span>
    </button>
  )
}
