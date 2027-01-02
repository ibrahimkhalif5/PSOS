// Try again or leave it
export function OAuthRecoveryActions({ canSkip, onRetry, onSkip, busy = false }) {
  return (
    <div className="acct-actions" role="group" aria-label="Google authorization options">
      <button
        className="button small-parent-button"
        type="button"
        disabled={busy}
        onClick={onRetry}
      >
        Try again
      </button>
      {canSkip && (
        <button className="text-button" type="button" disabled={busy} onClick={onSkip}>
          Not now
        </button>
      )}
    </div>
  )
}
