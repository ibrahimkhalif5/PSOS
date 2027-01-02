// Family pop-ups
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'

// Pop-up box
function FamilyDialog({ title, onClose, children }) {
  const dialog = useRef(null)
  useEffect(() => {
    const element = dialog.current
    if (!element.open) element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="account-management-dialog fam-dialog"
      aria-labelledby="fam-dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose()
      }}
    >
      <div className="account-management-dialog__surface">
        <header className="account-management-dialog__header">
          <h2 id="fam-dialog-title">{title}</h2>
          <button
            className="account-management-dialog__close"
            type="button"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </header>
        <div className="account-management-dialog__body">{children}</div>
      </div>
    </dialog>
  )
}

// The server has no way to change a saved family yet, so Save stays off.
export function FamilyDetailsForm({ household, onClose }) {
  const [draft, setDraft] = useState({
    name: household.name || '',
    cityProvince: household.cityProvince || '',
    postalCode: household.postalCode || '',
  })
  const change = (field) => (event) =>
    setDraft((current) => ({ ...current, [field]: event.target.value }))
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <p className="fam-soon">
        <b>Coming soon.</b> You can look around, but changes can’t be saved yet.
      </p>
      <div className="fam-fields">
        <label className="is-wide">
          Family name (optional)
          <input
            value={draft.name}
            onChange={change('name')}
            placeholder="e.g. The Rivera Family"
          />
        </label>
        <label>
          City / Province (optional)
          <input value={draft.cityProvince} onChange={change('cityProvince')} />
        </label>
        <label>
          Postal code (optional)
          <input value={draft.postalCode} onChange={change('postalCode')} />
        </label>
      </div>
      <div className="fam-form-buttons">
        <button className="fam-button" type="button" onClick={onClose}>Close</button>
        <button className="fam-button is-main" type="submit" disabled>Save</button>
      </div>
    </form>
  )
}

// The server can’t join two people yet, so Merge stays off.
export function MergeForm({ member, family, onClose }) {
  const others = family.filter(({ id }) => id !== member.id)
  const [otherId, setOtherId] = useState(others[0]?.id || '')
  const other = others.find(({ id }) => id === otherId)
  if (!other)
    return (
      <>
        <p className="fam-dialog-text">
          Merge is for when the same person was added twice. {member.name} is the only
          person here, so there’s nobody to merge with.
        </p>
        <div className="fam-form-buttons">
          <button className="fam-button" type="button" onClick={onClose}>Close</button>
        </div>
      </>
    )
  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <p className="fam-soon">
        <b>Coming soon.</b> You can look around, but nobody will be merged yet.
      </p>
      <p className="fam-dialog-text">
        Use this when the same person was added twice. Everything will be kept under one
        name.
      </p>
      <div className="fam-fields">
        <label className="is-wide">
          Who is the same person as {member.name}?
          <select value={otherId} onChange={(event) => setOtherId(event.target.value)}>
            {others.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="fam-dialog-text">
        <b>{other.name}</b> will be joined into <b>{member.name}</b>.
      </p>
      <div className="fam-form-buttons">
        <button className="fam-button" type="button" onClick={onClose}>Close</button>
        <button className="fam-button is-main" type="submit" disabled>Merge</button>
      </div>
    </form>
  )
}

// Family details pop-up
export function FamilyDetailsDialog(props) {
  return (
    <FamilyDialog title="Edit family details" onClose={props.onClose}>
      <FamilyDetailsForm {...props} />
    </FamilyDialog>
  )
}

// Merge pop-up
export function MergeDialog(props) {
  return (
    <FamilyDialog title={`Merge ${props.member.name}`} onClose={props.onClose}>
      <MergeForm {...props} />
    </FamilyDialog>
  )
}
