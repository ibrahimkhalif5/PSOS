// Account deletion choices
import { Link } from 'react-router-dom'
import { ArrowRight, House, LockKeyhole, UserRound } from 'lucide-react'

const lockedNotes = {
  account: {
    owner: (family) => (
      <>
        You can’t delete only your account, because you’re the only parent in {family}. To
        leave, choose <b>Delete my account and family</b>.
      </>
    ),
    coparent: (family) => (
      <>
        You can’t delete your account yet, because you’re connected to {family}. Ask the
        primary parent to remove you from the family first.
      </>
    ),
    'shared-owner': (family) => (
      <>
        You can’t delete only your account, because you’re the primary parent of {family}.
        To leave, choose <b>Delete my account and family</b>.
      </>
    ),
  },
  household: {
    'no-family': () => (
      <>
        You don’t have a family to delete. Choose <b>Delete my account</b> instead.
      </>
    ),
    coparent: () => (
      <>You can’t delete the family. Only the primary parent can do that.</>
    ),
    'shared-owner': () => (
      <>
        You can’t delete the family yet, because another parent is connected. Remove them
        in <b>My Family</b> first. Later, you’ll also be able to hand the family over to
        them.
      </>
    ),
  },
}

// One choice
function Option({
  scope,
  choice,
  onChoose,
  disabled,
  icon: Icon,
  title,
  description,
  note,
  children,
}) {
  const selected = choice === scope
  return (
    <div className={`delete-option${selected ? ' is-selected' : ''}`}>
      <label>
        <input
          type="radio"
          name="deletionScope"
          value={scope}
          checked={selected}
          onChange={() => onChoose(scope)}
          disabled={disabled}
        />
        <span className="settings-tile">
          <Icon size={23} aria-hidden="true" />
        </span>
        <span className="delete-option-text">
          <strong>{title}</strong>
          <span>{description}</span>
        </span>
      </label>
      <div role="status">
        {selected && note && (
          <p className="delete-lock">
            <LockKeyhole size={17} aria-hidden="true" />
            <span>{note}</span>
          </p>
        )}
      </div>
      {selected && children}
    </div>
  )
}

// All choices
export function AccountDeletionOptions({ kind, familyName, choice, onChoose, disabled }) {
  if (kind === 'unknown')
    return (
      <p className="parent-form-message is-error" role="alert">
        We couldn’t check your family details, so you can’t delete your account right now.
        Reload this page and try again.
      </p>
    )

  const family = familyName ? <b>{familyName}</b> : 'your family'
  return (
    <fieldset className="delete-options">
      <legend>What do you want to delete?</legend>
      <Option
        scope="account"
        choice={choice}
        onChoose={onChoose}
        disabled={disabled}
        icon={UserRound}
        title="Delete my account"
        description="Deletes your name, email, sign-in, preferences and connected Gmail and calendar accounts."
        note={lockedNotes.account[kind]?.(family)}
      />
      <Option
        scope="household"
        choice={choice}
        onChoose={onChoose}
        disabled={disabled}
        icon={House}
        title="Delete my account and family"
        description="Deletes your account, your family, everyone you added to it and your family’s saved sources."
        note={lockedNotes.household[kind]?.()}
      >
        {kind === 'shared-owner' && (
          <Link className="settings-button" to="/parent/family">
            Go to My Family <ArrowRight size={17} aria-hidden="true" />
          </Link>
        )}
      </Option>
    </fieldset>
  )
}
