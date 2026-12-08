import { GoogleSignInButton } from './GoogleSignInButton'

export function RegistrationSocialOptions({ onGoogleCredential, disabled = false }) {
  return <section className="parent-registration-social" aria-label="Alternative registration options">
    <div className="parent-registration-divider"><span>OR SIGN UP WITH</span></div>
    <div className="parent-registration-social-stack">
      <div className="parent-social-google-wrap"><GoogleSignInButton onCredential={onGoogleCredential} disabled={disabled} /></div>
      <button className="parent-social-button parent-social-apple" type="button" disabled title="Apple sign-in is not available yet." aria-describedby="apple-sign-in-unavailable">
        <AppleLogo />
        <span>Continue with Apple</span>
      </button>
    </div>
    <p className="parent-registration-social-notice" id="apple-sign-in-unavailable" role="status">Apple sign-in isn’t available yet.</p>
  </section>
}

function AppleLogo() {
  return <svg className="parent-social-apple-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M17.05 12.54c-.02-2.19 1.79-3.25 1.87-3.3-1.02-1.49-2.6-1.69-3.16-1.71-1.34-.14-2.64.8-3.32.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.82.86-3.57 2.18-1.52 2.64-.39 6.55 1.1 8.69.72 1.05 1.57 2.22 2.69 2.18 1.08-.04 1.49-.7 2.8-.7 1.3 0 1.68.7 2.82.68 1.17-.02 1.91-1.06 2.62-2.12.82-1.2 1.15-2.37 1.17-2.43-.03-.01-2.14-.82-2.16-3.51zM14.87 6.1c.6-.73 1.01-1.74.9-2.75-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.23z" />
  </svg>
}
