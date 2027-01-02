// Account deletion error
export function AccountDeletionInlineError({ code, message, household }) {
  if (code !== 'COPARENT_ACCOUNT_DELETION_NOT_ALLOWED') {
    return (
      <p className="parent-form-message is-error" role="alert">
        {message}
      </p>
    )
  }

  return (
    <div
      className="parent-form-message is-error account-deletion-membership-error"
      role="alert"
    >
      <strong>You can’t delete your account yet</strong>
      {household?.name ? (
        <p>
          You’re still connected to <strong>{household.name}</strong>.
        </p>
      ) : (
        <p>You’re still connected to a family.</p>
      )}
      <p>Ask the primary parent to remove you in My Family, then try again.</p>
    </div>
  )
}
