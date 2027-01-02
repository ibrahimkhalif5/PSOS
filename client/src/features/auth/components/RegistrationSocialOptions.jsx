// Register with Google or Microsoft
import { MicrosoftSignInButton } from './MicrosoftSignInButton'

export function RegistrationSocialOptions({ children, disabled = false }) {
  return (
    <section
      className="parent-registration-social"
      aria-label="Alternative registration options"
    >
      <div className="parent-registration-divider">
        <span>OR SIGN UP WITH</span>
      </div>
      <div className="parent-registration-social-stack">
        <div className="parent-social-google-wrap">{children}</div>
        <MicrosoftSignInButton disabled={disabled} />
      </div>
    </section>
  )
}
