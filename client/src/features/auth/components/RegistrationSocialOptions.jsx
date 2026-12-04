import { useState } from 'react'

export function RegistrationSocialOptions() {
  const [notice, setNotice] = useState('')

  return <section className="parent-registration-social" aria-label="Alternative registration options">
    <div className="parent-registration-divider"><span>OR SIGN UP WITH</span></div>
    <div className="parent-registration-social-stack">
      <button className="parent-social-button parent-social-google" type="button" onClick={() => setNotice('Google registration is not available yet. Use email and password.') }>
        <GoogleLogo />
        <span>Continue with Google</span>
      </button>
      <button className="parent-social-button parent-social-apple" type="button" onClick={() => setNotice('Apple registration is not available yet. Use email and password.') }>
        <AppleLogo />
        <span>Continue with Apple</span>
      </button>
    </div>
    {notice && <p className="parent-registration-social-notice" role="status">{notice}</p>}
  </section>
}

function GoogleLogo() {
  return <svg className="parent-social-google-logo" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#4285F4" d="M43.6 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11c-.5 2.7-2 5-4.3 6.5v5.4h7c4.1-3.8 6.4-9.3 6.4-15.9z" />
    <path fill="#34A853" d="M24 44c5.9 0 10.9-2 14.5-5.5l-7-5.4c-2 1.3-4.5 2.1-7.5 2.1-5.8 0-10.7-3.9-12.5-9.1H4.3v5.6C7.9 39 15.3 44 24 44z" />
    <path fill="#FBBC05" d="M11.5 26.1c-.4-1.3-.7-2.7-.7-4.1s.3-2.8.7-4.1v-5.6H4.3C2.8 15.2 2 18.5 2 22s.8 6.8 2.3 9.7l7.2-5.6z" />
    <path fill="#EA4335" d="M24 9.5c3.2 0 6.1 1.1 8.3 3.3l6.2-6.2C34.9 2.8 29.9 1 24 1 15.3 1 7.9 6 4.3 13.7l7.2 5.6c1.8-5.3 6.7-9.2 12.5-9.2z" />
  </svg>
}

function AppleLogo() {
  return <svg className="parent-social-apple-logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M17.05 12.54c-.02-2.19 1.79-3.25 1.87-3.3-1.02-1.49-2.6-1.69-3.16-1.71-1.34-.14-2.64.8-3.32.8-.69 0-1.74-.78-2.86-.76-1.47.02-2.82.86-3.57 2.18-1.52 2.64-.39 6.55 1.1 8.69.72 1.05 1.57 2.22 2.69 2.18 1.08-.04 1.49-.7 2.8-.7 1.3 0 1.68.7 2.82.68 1.17-.02 1.91-1.06 2.62-2.12.82-1.2 1.15-2.37 1.17-2.43-.03-.01-2.14-.82-2.16-3.51zM14.87 6.1c.6-.73 1.01-1.74.9-2.75-.87.04-1.92.58-2.54 1.31-.56.65-1.05 1.68-.92 2.67.97.08 1.96-.49 2.56-1.23z" />
  </svg>
}
