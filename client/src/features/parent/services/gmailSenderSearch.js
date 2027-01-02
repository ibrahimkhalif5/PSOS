export const EMAILS_PER_PAGE = 50
export const EMAILS_PER_SEARCH = 500

// Same rules the server applies when the choices are saved: one bare address, no display name.
export function parseSenderAddress(value) {
  const address = (value || '').trim()
  const [local, domain, extra] = address.split('@')
  if (
    !local ||
    !domain ||
    extra !== undefined ||
    address.length > 254 ||
    local.length > 64
  )
    return null
  if (!local.split('.').every((part) => /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+$/.test(part)))
    return null
  if (
    !domain.includes('.') ||
    !domain
      .split('.')
      .every((part) => /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(part))
  )
    return null
  return address.toLowerCase()
}

export function mergeSenders(existing, added) {
  const byEmail = new Map(existing.map((sender) => [sender.email, sender]))
  for (const sender of added)
    if (!byEmail.has(sender.email)) byEmail.set(sender.email, sender)
  return [...byEmail.values()]
}

export function filterSenders(senders, query) {
  const search = query.trim().toLowerCase()
  if (!search) return senders
  return senders.filter(
    (sender) =>
      sender.email.includes(search) || sender.name.toLowerCase().includes(search),
  )
}

// Gmail hands over senders one batch of recent emails at a time. Everything loaded is kept, so
// typing filters it instantly, and older batches are read only while nothing new matches.
// getQuery is read on every batch because the person may keep typing during the scan.
export async function scanSenders({
  fetchPage,
  known,
  getQuery,
  onBatch,
  isCurrent = () => true,
}) {
  let { senders, nextPageToken, checked } = known
  const alreadyLoaded = senders
  const limit = checked + EMAILS_PER_SEARCH
  let foundNew
  do {
    const page = await fetchPage({
      limit: EMAILS_PER_PAGE,
      pageToken: nextPageToken || undefined,
    })
    if (!isCurrent()) return
    senders = mergeSenders(senders, page.senders)
    nextPageToken = page.nextPageToken || ''
    checked += EMAILS_PER_PAGE
    onBatch({ senders, nextPageToken, checked })
    const query = getQuery().trim()
    foundNew =
      !query ||
      filterSenders(senders, query).length > filterSenders(alreadyLoaded, query).length
  } while (!foundNew && nextPageToken && checked < limit)
}

export function describeSenderSearch({ search, count, checked, hasMore }) {
  if (count) {
    if (!search)
      return hasMore ? 'People who emailed you most recently:' : 'People who emailed you:'
    return `${count} ${count === 1 ? 'match' : 'matches'} for “${search}”`
  }
  if (!search)
    return hasMore
      ? 'No senders in your most recent emails.'
      : 'We didn’t find any email in this account.'
  return hasMore
    ? `No match for “${search}” in about your latest ${checked} emails.`
    : `No match for “${search}” in this Gmail account.`
}
