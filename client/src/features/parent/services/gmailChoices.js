// Two ways to watch: chosen people, or the whole inbox
export const INBOX = 'INBOX'

export function isWholeInbox({ labelIds = [] } = {}) {
  return labelIds.includes(INBOX)
}

// Labels chosen before this page offered only people or the inbox
export function getOtherLabels({ labelIds = [] } = {}) {
  return labelIds.filter((id) => id !== INBOX)
}

// What to save for the picked way
export function buildChoices(mode, choices) {
  const { senderEmails = [], blockedSenderEmails = [], blockedLabelIds = [] } = choices
  const otherLabels = getOtherLabels(choices)
  if (mode === 'inbox')
    return {
      senderEmails: [],
      labelIds: [INBOX, ...otherLabels],
      blockedSenderEmails,
      blockedLabelIds,
    }

  // Left-out people only matter with the inbox or a label
  const leftOut = blockedSenderEmails.filter((email) => !senderEmails.includes(email))
  return {
    senderEmails,
    labelIds: otherLabels,
    blockedSenderEmails: otherLabels.length ? leftOut : [],
    blockedLabelIds,
  }
}

// Going from people to the whole inbox needs a new yes
export function startsWholeInbox(before, next) {
  return isWholeInbox(next) && !isWholeInbox(before)
}
