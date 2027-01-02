// Family members
import { useState } from 'react'
import {
  Check,
  GraduationCap,
  Merge,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { initials, relationshipLabel, relationships } from './familyFormatting'

const tones = ['is-olive', 'is-terracotta', 'is-teal', 'is-yellow']

// Add or edit member
function MemberForm({ editing, draft, onDraft, onSubmit, onClose, busy }) {
  const change = (field) => (event) =>
    onDraft((current) => ({ ...current, [field]: event.target.value }))
  return (
    <form className="fam-card fam-form" onSubmit={onSubmit}>
      <div className="fam-form-heading">
        <h3>{editing ? 'Edit details' : 'Add someone'}</h3>
        <button type="button" aria-label="Close form" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="fam-fields">
        <label>
          Name or nickname
          <input
            value={draft.name}
            onChange={change('name')}
            placeholder="e.g. Olivia"
            autoFocus
            required
          />
        </label>
        <label>
          Relationship
          <select value={draft.relationship} onChange={change('relationship')}>
            {relationships.map((value) => (
              <option key={value} value={value}>
                {relationshipLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Another name they go by (optional)
          <input value={draft.nickname} onChange={change('nickname')} />
        </label>
        <label>
          School (optional)
          <input value={draft.school} onChange={change('school')} />
        </label>
      </div>
      <div className="fam-form-buttons">
        <button className="fam-button" type="button" onClick={onClose}>Cancel</button>
        <button className="fam-button is-main" type="submit" disabled={busy}>
          <Check size={17} aria-hidden="true" /> {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

// One member
function MemberCard({ member, tone, busy, onEdit, onMerge, onRemove }) {
  return (
    <article className="fam-card fam-person">
      <div className="fam-person-top">
        <span className={`fam-face ${tone}`} aria-hidden="true">
          {initials(member.name)}
        </span>
        <div>
          <h3>{member.name}</h3>
          <p>
            {relationshipLabel(member.relationship)}
            {member.nickname ? ` · ${member.nickname}` : ''}
          </p>
        </div>
      </div>
      {(member.school || member.grade) && (
        <p className="fam-chip">
          <GraduationCap size={16} aria-hidden="true" />
          <span>{[member.school, member.grade].filter(Boolean).join(' · ')}</span>
        </p>
      )}
      <div className="fam-person-actions">
        <button
          type="button"
          aria-label={`Edit ${member.name}`}
          disabled={busy}
          onClick={() => onEdit(member)}
        >
          <Pencil size={16} aria-hidden="true" /> Edit
        </button>
        <button
          type="button"
          aria-label={`Merge ${member.name} with someone else`}
          disabled={busy}
          onClick={() => onMerge(member)}
        >
          <Merge size={16} aria-hidden="true" /> Merge
        </button>
        <button
          className="is-danger"
          type="button"
          aria-label={`Remove ${member.name}`}
          disabled={busy}
          onClick={() => onRemove(member)}
        >
          <Trash2 size={16} aria-hidden="true" /> Remove
        </button>
      </div>
    </article>
  )
}

// All members
export function FamilyPeople({
  family,
  loading,
  busy,
  formOpen,
  editingId,
  draft,
  onDraft,
  onAdd,
  onEdit,
  onMerge,
  onRemove,
  onSubmit,
  onCloseForm,
}) {
  const form = (
    <MemberForm
      key={editingId || 'new'}
      editing={Boolean(editingId)}
      draft={draft}
      onDraft={onDraft}
      onSubmit={onSubmit}
      onClose={onCloseForm}
      busy={busy}
    />
  )
  return (
    <section className="fam-section" aria-labelledby="fam-people-title">
      <header className="fam-section-heading">
        <h2 id="fam-people-title">Who are you keeping track of?</h2>
        <p>Add names now, or we’ll learn as you go.</p>
      </header>
      {loading ? (
        <p className="parent-inline-notice" role="status">Loading your family…</p>
      ) : (
        <div className="fam-grid">
          {family.map((member, index) =>
            formOpen && editingId === member.id ? (
              <div className="fam-form-slot" key={member.id}>
                {form}
              </div>
            ) : (
              <MemberCard
                key={member.id}
                member={member}
                tone={tones[index % tones.length]}
                busy={busy}
                onEdit={onEdit}
                onMerge={onMerge}
                onRemove={onRemove}
              />
            ),
          )}
          {formOpen && !editingId ? (
            <div className="fam-form-slot">{form}</div>
          ) : (
            <button className="fam-add" type="button" disabled={busy} onClick={onAdd}>
              <span className="fam-tile" aria-hidden="true">
                <Plus size={22} />
              </span>
              <b>Add someone</b>
              <span>Just a name or nickname is enough</span>
            </button>
          )}
        </div>
      )}
    </section>
  )
}

// An example until the server can suggest people from emails. It never adds anyone.
export function FamilySuggestionExample() {
  const [answer, setAnswer] = useState('')
  if (answer === 'no') return null
  return (
    <section className="fam-suggestion" aria-label="Example suggestion">
      <span className="fam-tile is-yellow" aria-hidden="true">
        <Sparkles size={21} />
      </span>
      <div>
        <h3>
          Looks like several emails are about Ella. Add Ella? <small>Example</small>
        </h3>
        <p role="status">
          {answer === 'yes'
            ? 'This is only an example, so nobody was added. Suggestions from your own emails are coming soon.'
            : 'We never add anyone unless you say yes.'}
        </p>
      </div>
      <div className="fam-suggestion-buttons">
        <button className="fam-button" type="button" onClick={() => setAnswer('no')}>
          {answer === 'yes' ? 'Close' : 'Not now'}
        </button>
        {answer !== 'yes' && (
          <button
            className="fam-button is-main"
            type="button"
            onClick={() => setAnswer('yes')}
          >
            <Plus size={17} aria-hidden="true" /> Add Ella
          </button>
        )}
      </div>
    </section>
  )
}
