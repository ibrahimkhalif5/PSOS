export function AccountDeletionInlineError({
  code,
  message,
  household,
}) {
  if (code !== 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED') {
    return <p className="parent-form-message is-error" role="alert">{message}</p>
  }

  return <div className="parent-form-message is-error account-deletion-membership-error" role="alert">
    <strong>Unable to delete your account</strong>
    {household?.name
      ? <p>You are currently a member of <strong>{household.name}</strong>, managed by the primary owner.</p>
      : <p>You are currently a member of a shared household, managed by its primary owner.</p>}
    <p>Ask the primary owner to remove your access in Family settings. Then return to Account Settings and try again.</p>
  </div>
}
