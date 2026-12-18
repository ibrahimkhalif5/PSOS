export function AccountDeletionReasonField({
  reasons,
  reason,
  onReasonChange,
  reasonExplanation,
  onReasonExplanationChange,
  reasonExplanationError = '',
  disabled = false,
}) {
  const explanationId = 'account-deletion-reason-explanation'
  const explanationErrorId = 'account-deletion-reason-explanation-error'

  return <>
    <label className="settings-field">
      Reason for leaving
      <select value={reason} onChange={onReasonChange} required disabled={disabled}>
        <option value="">Select a reason</option>
        {reasons.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
    </label>
    {reason === 'other' && <label className="settings-field account-deletion-explanation">
      Please tell us why you're leaving
      <textarea
        id={explanationId}
        value={reasonExplanation}
        onChange={onReasonExplanationChange}
        placeholder="Please provide a brief explanation..."
        required
        maxLength={1000}
        rows={3}
        disabled={disabled}
        aria-invalid={Boolean(reasonExplanationError)}
        aria-describedby={reasonExplanationError ? explanationErrorId : undefined}
      />
      {reasonExplanationError && <span
        className="account-deletion-explanation__error"
        id={explanationErrorId}
        role="alert"
      >{reasonExplanationError}</span>}
    </label>}
  </>
}
