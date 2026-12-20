export function isGoogleSignInConsentComplete({ ageConfirmed, policiesAccepted }) {
  return ageConfirmed === true && policiesAccepted === true
}

export function getGoogleSignInConsentDescription(mode = 'google') {
  return mode === 'registration'
    ? 'Confirm your age and review ParentSOS’s policies before creating your account.'
    : 'Please confirm your age and agree to our terms to continue.'
}
