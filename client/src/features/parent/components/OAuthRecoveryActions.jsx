export function OAuthRecoveryActions({ canSkip, onRetry, onSkip, busy = false }) {
  return <div className="authorization-recovery-actions" role="group" aria-label="Google authorization options">
    <button className="account-action" type="button" disabled={busy} onClick={onRetry}>Retry</button>
    {canSkip && <button className="text-button" type="button" disabled={busy} onClick={onSkip}>Skip for now</button>}
  </div>
}
