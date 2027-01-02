import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FamilyDetailsForm, MergeForm } from '../components/FamilyDialogs'
import { FamilyParents } from '../components/FamilyParents'
import { FamilyPeople, FamilySuggestionExample } from '../components/FamilyPeople'

const nothing = () => {}
const alex = { id: 'a', name: 'Alex', relationship: 'child', school: 'Greenwood Elementary' }
const sara = { id: 's', name: 'Sara', relationship: 'child' }
const draft = { name: '', nickname: '', relationship: 'child', school: '' }
const render = (component, props) => renderToStaticMarkup(createElement(component, props))
const people = (props) => render(FamilyPeople, { family: [alex, sara], loading: false, busy: false, formOpen: false, editingId: null, draft, onDraft: nothing, onAdd: nothing, onEdit: nothing, onMerge: nothing, onRemove: nothing, onSubmit: nothing, onCloseForm: nothing, ...props })
const parents = (props) => render(FamilyParents, {
  accountName: 'Jordan Rivera', role: 'owner', coParent: null, loading: false, error: '', busy: false, onRemoveParent: nothing,
  invite: { email: '', onEmail: nothing, onSend: nothing, pendingCount: 0, needsReview: false },
  history: { rows: [], open: false, canClear: false, clearNotice: '', onClear: nothing, onCancel: nothing }, ...props,
})

describe('Family page', () => {
  it('gives each person a card with Edit, Merge and Remove', () => {
    const markup = people()
    expect(markup).toContain('Who are you keeping track of?')
    expect(markup).toContain('Add names now, or we’ll learn as you go.')
    expect(markup).toContain('Greenwood Elementary')
    for (const action of ['Edit Alex', 'Merge Alex with someone else', 'Remove Alex', 'Edit Sara']) expect(markup).toContain(`aria-label="${action}"`)
    expect(markup).toContain('Just a name or nickname is enough')
  })

  it('opens the form in place of the person being edited', () => {
    const markup = people({ formOpen: true, editingId: 'a', draft: { ...draft, name: 'Alex' } })
    expect(markup).toContain('Edit details')
    expect(markup).not.toContain('aria-label="Edit Alex"')
    expect(markup).toContain('aria-label="Edit Sara"')
  })

  it('marks the suggestion as an example', () => {
    const markup = render(FamilySuggestionExample)
    expect(markup).toContain('Looks like several emails are about Ella. Add Ella?')
    expect(markup).toContain('Example')
    expect(markup).toContain('We never add anyone unless you say yes.')
  })

  it('lets the primary parent invite when nobody else is connected', () => {
    const markup = parents()
    expect(markup).toContain('Primary parent')
    expect(markup).toContain('Invite another parent')
    expect(markup).not.toContain('Remove parent')
  })

  it('shows the connected parent instead of the invitation', () => {
    const markup = parents({ coParent: { status: 'accepted', acceptedAt: '2026-12-01T12:00:00Z', user: { firstName: 'Sam', lastName: 'Rivera', email: 'sam@example.test' } } })
    expect(markup).toContain('Sam Rivera')
    expect(markup).toContain('Remove parent')
    expect(markup).not.toContain('Invite another parent')
  })

  it('does not offer parent controls to the other parent', () => {
    const markup = parents({ role: 'coparent' })
    expect(markup).toContain('Only the primary parent can invite or remove parents.')
    expect(markup).not.toContain('Primary parent<')
    expect(markup).not.toContain('Invite another parent')
  })

  it('offers to cancel only an invitation that is waiting', () => {
    const row = (id, status) => ({ label: status, invitation: { id, status, email: `${id}@example.test`, createdAt: '2026-12-01T12:00:00Z', expiresAt: '2026-12-08T12:00:00Z' } })
    const markup = parents({ history: { rows: [row('one', 'pending'), row('two', 'expired')], open: true, canClear: true, clearNotice: '', onClear: nothing, onCancel: nothing } })
    expect(markup).toContain('Invitation history (2)')
    expect(markup.match(/Cancel invitation/g)).toHaveLength(1)
  })

  it('says family details and merging can’t be saved yet', () => {
    const details = render(FamilyDetailsForm, { household: { name: 'The Rivera Family' }, onClose: nothing })
    const merge = render(MergeForm, { member: alex, family: [alex, sara], onClose: nothing })
    for (const markup of [details, merge]) {
      expect(markup).toContain('Coming soon.')
      expect(markup).toMatch(/type="submit" disabled=""/)
    }
    expect(merge).toContain('Who is the same person as Alex?')
    expect(render(MergeForm, { member: alex, family: [alex], onClose: nothing })).toContain('nobody to merge with')
  })
})
