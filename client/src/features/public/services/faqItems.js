import faqText from './faqText'

const pick = (...ids) => ids.map((id) => ({ id, ...faqText[id] }))

export const faqGroups = [
  { id: 'getting-started', title: 'Getting started', items: pick('what', 'create') },
  {
    id: 'household',
    title: 'Your household',
    items: pick('both-parents', 'invite', 'members'),
  },
  {
    id: 'connections',
    title: 'Gmail and Calendar',
    items: pick('calendar', 'optional', 'disconnect'),
  },
  { id: 'privacy', title: 'Privacy and account', items: pick('private', 'delete') },
]

export const faqCount = faqGroups.reduce((total, group) => total + group.items.length, 0)

// The ones parents ask before they sign up.
export const homeFaqItems = pick('optional', 'both-parents', 'private', 'disconnect')
