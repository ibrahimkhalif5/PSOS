// Reason for deleting the account
const maxLength = 500

// The server refuses extra fields in a deletion request, so this text is not sent yet.
export function DeletionReasonDetails({ reason, value, onChange, disabled }) {
  if (reason !== 'other') return null
  return (
    <label className="settings-field">
      Tell us why (optional)
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        rows={3}
        placeholder="Type your reason here"
        disabled={disabled}
      />
      <span className="delete-count">
        {value.length} of {maxLength}
      </span>
    </label>
  )
}
