// Parents and co-parent
import { ChevronDown, History, UserPlus } from 'lucide-react'
import { formatDate, initials } from './familyFormatting'

// One parent
function ParentCard({ name, detail, pill, children }) {
  return (
    <article className="fam-card fam-parent">
      <div className="fam-person-top">
        <span className="fam-face is-teal" aria-hidden="true">
          {initials(name)}
        </span>
        <div>
          <h3>{name}</h3>
          <p>{detail}</p>
        </div>
        <span className="fam-pill">{pill}</span>
      </div>
      {children}
    </article>
  )
}

// Invite co-parent
function InviteCard({
  email,
  onEmail,
  onSend,
  busy,
  loading,
  pendingCount,
  needsReview,
}) {
  return (
    <article className="fam-card">
      <div className="fam-person-top">
        <span className="fam-tile is-yellow" aria-hidden="true">
          <UserPlus size={22} />
        </span>
        <div>
          <h3>Invite another parent</h3>
          <p>They get their own login. The link lasts seven days.</p>
        </div>
      </div>
      {needsReview ? (
        <p className="parent-inline-notice" role="status">
          An old invitation to the parent you removed is still waiting. Cancel it below
          before you send a new one.
        </p>
      ) : (
        pendingCount > 0 && (
          <p className="parent-inline-notice" role="status">
            An invitation is waiting for an answer. Cancel it below before you send
            another.
          </p>
        )
      )}
      <form className="fam-invite" onSubmit={onSend}>
        <label className="fam-sr" htmlFor="coparent-email">Their email address</label>
        <input
          id="coparent-email"
          type="email"
          value={email}
          onChange={(event) => onEmail(event.target.value)}
          placeholder="name@example.ca"
          maxLength={254}
          required
          disabled={busy || loading}
        />
        <button className="fam-button is-main" type="submit" disabled={busy || loading}>
          {busy ? 'Sending…' : 'Invite'}
        </button>
      </form>
    </article>
  )
}

// Past invitations
function InvitationHistory({
  rows,
  open,
  canClear,
  clearNotice,
  loading,
  busy,
  onClear,
  onCancel,
}) {
  if (!loading && rows.length === 0 && !clearNotice) return null
  return (
    <details className="fam-history" open={open}>
      <summary>
        <History size={17} aria-hidden="true" /> Invitation history ({rows.length}){' '}
        <ChevronDown size={17} aria-hidden="true" />
      </summary>
      <div className="fam-card">
        {clearNotice && (
          <p className="parent-inline-notice" role="status">
            {clearNotice}
          </p>
        )}
        {loading && <p role="status">Checking your invitations…</p>}
        {rows.map(({ invitation, label }) => (
          <div className="fam-history-row" key={invitation.id}>
            <div>
              <b>{invitation.email}</b>
              <p>
                <span className={`fam-status is-${invitation.status}`}>{label}</span> Sent{' '}
                {formatDate(invitation.createdAt)} · Expires{' '}
                {formatDate(invitation.expiresAt)}
              </p>
            </div>
            {invitation.status === 'pending' && (
              <button
                className="fam-button"
                type="button"
                disabled={busy}
                onClick={() => onCancel(invitation)}
              >
                Cancel invitation
              </button>
            )}
          </div>
        ))}
        {canClear && (
          <button
            className="fam-button"
            type="button"
            disabled={loading}
            onClick={onClear}
          >
            Clear old invitations
          </button>
        )}
      </div>
    </details>
  )
}

// All parents
export function FamilyParents({
  accountName,
  role,
  coParent,
  loading,
  error,
  busy,
  invite,
  history,
  onRemoveParent,
}) {
  const accepted = coParent?.status === 'accepted'
  const otherName =
    [coParent?.user?.firstName, coParent?.user?.lastName].filter(Boolean).join(' ') ||
    'Another parent'
  return (
    <section className="fam-section" aria-labelledby="fam-parents-title">
      <header className="fam-section-heading">
        <h2 id="fam-parents-title">Parents</h2>
        <p>Adults who can see and manage this family.</p>
      </header>
      {error && (
        <p className="parent-form-message is-error" role="alert">
          {error}
        </p>
      )}
      {!role && loading && (
        <p className="parent-inline-notice" role="status">
          Checking who can manage this family…
        </p>
      )}
      {role && (
        <div className="fam-grid is-two">
          <ParentCard
            name={accountName}
            detail="You"
            pill={role === 'owner' ? 'Primary parent' : 'Parent'}
          >
            <p className="fam-parent-note">
              {role === 'owner'
                ? 'Only you can invite or remove another parent, or delete the family.'
                : 'You share this family. Only the primary parent can invite or remove parents.'}
            </p>
          </ParentCard>
          {role === 'owner' && accepted && (
            <ParentCard
              name={otherName}
              detail={coParent.user?.email || 'Email not available'}
              pill="Parent"
            >
              <div className="fam-parent-foot">
                <p>Joined {formatDate(coParent.acceptedAt)}</p>
                <button
                  className="fam-button is-danger"
                  type="button"
                  disabled={busy}
                  onClick={onRemoveParent}
                >
                  Remove parent
                </button>
              </div>
            </ParentCard>
          )}
          {role === 'owner' && !accepted && (
            <InviteCard {...invite} busy={busy} loading={loading} />
          )}
        </div>
      )}
      {role === 'owner' && (
        <InvitationHistory {...history} loading={loading} busy={busy} />
      )}
    </section>
  )
}
