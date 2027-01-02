// Age and terms check for Google sign-up
import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { ArrowRight, Check, ShieldCheck } from 'lucide-react'
import { GoogleLogo } from './GoogleLogo'
import {
  getGoogleSignInConsentDescription,
  isGoogleSignInConsentComplete,
} from '../services/googleSignInConsent'
import './GoogleSignInConsentDialog.css'

export function GoogleSignInConsentDialog({
  open,
  onOpenChange,
  withGoogle = false,
  onAccept,
  busy = false,
}) {
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [policiesAccepted, setPoliciesAccepted] = useState(false)
  const consentComplete = isGoogleSignInConsentComplete({
    ageConfirmed,
    policiesAccepted,
  })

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

  return (
    <AlertDialog.Root open={open} onOpenChange={handleOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="account-consent-overlay" />
        <AlertDialog.Content
          className="account-consent-dialog"
          onEscapeKeyDown={(event) => {
            if (busy) event.preventDefault()
          }}
        >
          <span
            className={`account-consent-icon ${withGoogle ? 'is-google' : ''}`}
            aria-hidden="true"
          >
            {withGoogle ? <GoogleLogo /> : <ShieldCheck size={27} />}
          </span>
          <AlertDialog.Title className="account-consent-title">
            One last step
          </AlertDialog.Title>
          <AlertDialog.Description className="account-consent-description">
            {getGoogleSignInConsentDescription('registration')}
          </AlertDialog.Description>

          <div className="account-consent-options">
            <label className="account-consent-option">
              <input
                type="checkbox"
                checked={ageConfirmed}
                onChange={(event) => setAgeConfirmed(event.target.checked)}
                disabled={busy}
              />
              <span className="account-consent-tick" aria-hidden="true">
                <Check size={18} strokeWidth={3} />
              </span>
              <span>I am 18 years or older.</span>
            </label>
            <label className="account-consent-option">
              <input
                type="checkbox"
                checked={policiesAccepted}
                onChange={(event) => setPoliciesAccepted(event.target.checked)}
                disabled={busy}
              />
              <span className="account-consent-tick" aria-hidden="true">
                <Check size={18} strokeWidth={3} />
              </span>
              <span>
                I agree to the{' '}
                <Link to="/terms-of-service" target="_blank" rel="noopener noreferrer">
                  Terms of Use
                </Link>{' '}
                and have read the{' '}
                <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </div>

          <button
            className="account-consent-submit"
            type="button"
            onClick={acceptRegistration}
            disabled={!consentComplete || busy}
            aria-busy={busy}
          >
            {busy ? (
              'Please wait…'
            ) : !consentComplete ? (
              'Tick both boxes to continue'
            ) : (
              <>
                {withGoogle ? 'Continue with Google' : 'Create my account'}{' '}
                <ArrowRight size={18} aria-hidden="true" />
              </>
            )}
          </button>
          <AlertDialog.Cancel asChild>
            <button className="account-consent-back" type="button" disabled={busy}>
              Go back
            </button>
          </AlertDialog.Cancel>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
