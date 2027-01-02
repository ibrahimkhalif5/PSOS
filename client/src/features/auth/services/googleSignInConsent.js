export function isGoogleSignInConsentComplete({ ageConfirmed, policiesAccepted }) {
  return ageConfirmed === true && policiesAccepted === true
}

export function getGoogleSignInConsentDescription(mode = 'google') {
  return mode === 'registration'
    ? 'Confirm these two things and we’ll create your account.'
    : 'Please confirm your age and agree to our terms to continue.'
}
