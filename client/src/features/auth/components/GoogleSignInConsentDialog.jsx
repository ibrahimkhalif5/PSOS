import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { GoogleSignInButton } from './GoogleSignInButton'
import { getGoogleSignInConsentDescription, isGoogleSignInConsentComplete } from '../services/googleSignInConsent'

export function GoogleSignInConsentDialog({
  open,
  onOpenChange,
  mode = 'google',
  onCredential,
  onAccept,
  onError,
  busy = false,
  notice = '',
}) {
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [policiesAccepted, setPoliciesAccepted] = useState(false)
  const consentComplete = isGoogleSignInConsentComplete({ ageConfirmed, policiesAccepted })

  function handleOpenChange(nextOpen) {
    if (busy && !nextOpen) return
    if (!nextOpen) {
      setAgeConfirmed(false)
      setPoliciesAccepted(false)
    }
    onOpenChange(nextOpen)
  }

  function acceptRegistration() {
    if (!consentComplete || busy) return
    onAccept?.({
      ageConfirmed: true,
      acceptTermsOfService: true,
      acceptPrivacyPolicy: true,
    })
  }

  return <AlertDialog.Root open={open} onOpenChange={handleOpenChange}>
    <AlertDialog.Portal>
      <AlertDialog.Overlay className="ps-confirm-overlay" />
      <AlertDialog.Content
        className="ps-confirm-dialog account-consent-dialog"
        onEscapeKeyDown={(event) => { if (busy) event.preventDefault() }}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        <p className="ps-confirm-eyebrow">{mode === 'registration' ? 'One last step' : 'Before you continue'}</p>
        <AlertDialog.Title className="ps-confirm-title">
          {mode === 'registration' ? 'Create your account' : 'Continue with Google'}
        </AlertDialog.Title>
        <AlertDialog.Description className="ps-confirm-description">
          {getGoogleSignInConsentDescription(mode)}
        </AlertDialog.Description>

        <div className="account-consent-options">
          <label className="parent-checkbox account-consent-option">
            <input type="checkbox" checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} disabled={busy} />
            <span>I confirm that I am 18 years or older.</span>
          </label>
          <label className="parent-checkbox account-consent-option">
            <input type="checkbox" checked={policiesAccepted} onChange={(event) => setPoliciesAccepted(event.target.checked)} disabled={busy} />
            <span>
              I agree to the <Link to="/terms-of-service" target="_blank" rel="noopener noreferrer">Terms of Use</Link> and have read the <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>.
            </span>
          </label>
        </div>

        {notice && <p className="parent-form-message is-error account-consent-notice" role="alert">{notice}</p>}

        {mode === 'registration'
          ? <button
              className="button parent-submit account-consent-submit"
              type="button"
              onClick={acceptRegistration}
              disabled={!consentComplete || busy}
              aria-busy={busy}
            >{busy ? 'Creating account…' : 'Create account'}</button>
          : <div className={`account-consent-provider ${consentComplete ? 'is-enabled' : ''}`}>
              <GoogleSignInButton onCredential={onCredential} onError={onError} disabled={!consentComplete || busy} />
            </div>}

        <div className="ps-confirm-actions account-consent-actions">
          <AlertDialog.Cancel asChild>
            <button className="ps-confirm-button ps-confirm-button--cancel" type="button" disabled={busy}>Cancel</button>
          </AlertDialog.Cancel>
        </div>
      </AlertDialog.Content>
    </AlertDialog.Portal>
  </AlertDialog.Root>
}
