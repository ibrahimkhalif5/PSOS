import type { gmail_v1 } from 'googleapis';
import type { GmailCursor, GmailScope, GmailSyncState } from '../models/GmailConnection.js';
import { normalizeGmailMailbox, validateGmailPreferencesInput } from '../validation/gmailPreferences.js';
import { getProviderErrorDetails, isAuthorizationFailure, isRateLimitFailure } from './gmailConnections.js';

type Failure = NonNullable<GmailSyncState['lastFailure']> | 'reconnect_required' | 'changed' | 'invalid_scope';
export class DiscoveryFailure extends Error {
  constructor(
    readonly reason: Failure, readonly retryAt?: Date,
    readonly reconnectReason: 'authorization' | 'insufficient_permissions' = 'authorization'
  ) { super(reason); }
}

export function gmailSearches(scope: GmailScope) {
  // Use structured labelIds and only single, quoted mailbox literals. Reject query syntax.
  if (!validateGmailPreferencesInput(scope).success ||
      scope.senderEmails.some(sender => normalizeGmailMailbox(sender) !== sender || /[{}|]/.test(sender))) {
    throw new DiscoveryFailure('invalid_scope');
  }
  const searches = [
    ...scope.senderEmails.map(sender => ({ sender, label: undefined })),
    ...scope.labelIds.filter(id => id !== 'SPAM' && id !== 'TRASH')
      .map(label => ({ label, sender: undefined }))
  ];
  if (!searches.length) throw new DiscoveryFailure('invalid_scope');
  return searches;
}

export function listParameters(search: ReturnType<typeof gmailSearches>[number], cursor: GmailCursor, limit: number, approvedAt: Date) {
  // Gmail accepts seconds. Never round the authorization floor backwards.
  const from = Math.max(Math.ceil(approvedAt.getTime() / 1000), Math.floor(cursor.from.getTime() / 1000));
  const until = Math.ceil(cursor.until.getTime() / 1000);
  return {
    userId: 'me', fields: 'messages(id),nextPageToken', includeSpamTrash: false,
    q: (search.sender ? `from:"${search.sender}" ` : '') + `after:${from} before:${until}`,
    ...(search.label && { labelIds: [search.label] }),
    maxResults: limit, pageToken: cursor.pageToken
  };
}

export function metadataParameters(id: string) {
  return {
    userId: 'me', id, format: 'metadata', metadataHeaders: ['From'],
    fields: 'id,internalDate,labelIds,payload(headers(name,value))'
  };
}

export function fromMailbox(headers: gmail_v1.Schema$MessagePartHeader[]) {
  if (!Array.isArray(headers)) return null;
  const from = headers.filter(header => typeof header?.name === 'string' && header.name.toLowerCase() === 'from');
  const value = from.length === 1 && from[0].value;
  if (typeof value !== 'string' || !value || /[\r\n\0]/.test(value)) return null;
  // One bare address or a single name-addr. Reject lists, comments and ambiguous syntax.
  const named = /^(?:"[^"<>]*"|[^"<>@,;:()]*?)\s*<([^<>]+)>$/.exec(value.trim());
  return normalizeGmailMailbox(named ? named[1] : value);
}

export function parseCandidate(id: string, data: gmail_v1.Schema$Message, cursor: Pick<GmailCursor, 'from' | 'until'>) {
  if (data.id !== id || !data.internalDate || !/^\d{1,15}$/.test(data.internalDate)) {
    throw new DiscoveryFailure('provider_unavailable');
  }
  const receivedAt = new Date(Number(data.internalDate));
  const labelIds = data.labelIds ?? [];
  if (receivedAt < cursor.from || receivedAt >= cursor.until ||
      labelIds.includes('SPAM') || labelIds.includes('TRASH')) return null;
  const senderEmail = fromMailbox(data.payload?.headers ?? []);
  return senderEmail ? { messageId: id, receivedAt, senderEmail, labelIds } : null;
}

function retryAfter(error: unknown) {
  const headers = (error as { response?: { headers?: Headers | Record<string, string> } })?.response?.headers;
  const value = headers instanceof Headers ? headers.get('retry-after') :
    headers?.['retry-after'] ?? headers?.['Retry-After'];
  if (!value) return;
  const now = Date.now();
  const time = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  if (time > now && Number.isFinite(new Date(time).getTime())) return new Date(time);
}

// The worker owns its retries. Interactive reads can retry one transient failure.

export async function providerRead<T>(
  signal: AbortSignal, operation: () => Promise<T>, kind: 'list' | 'continuation' | 'metadata' | 'refresh',
  retryOnce = true
): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    if (signal.aborted) throw new DiscoveryFailure('timeout');
    let onTimeout: () => void;
    const timeout = new Promise<never>((_, reject) => {
      onTimeout = () => reject(new DiscoveryFailure('timeout'));
      signal.addEventListener('abort', onTimeout, { once: true });
    });
    try {
      return await Promise.race([operation(), timeout]);
    } catch (error) {
      if (error instanceof DiscoveryFailure) throw error;
      if (signal.aborted) throw new DiscoveryFailure('timeout');
      const { status, reasons } = getProviderErrorDetails(error);
      const retryAt = retryAfter(error);
      if (isRateLimitFailure(error)) throw new DiscoveryFailure('rate_limited', retryAt);
      const code = (error as { response?: { data?: { error?: unknown } } })?.response?.data?.error;
      if (code === 'invalid_client' || code === 'unauthorized_client' || reasons.includes('accessNotConfigured')) {
        throw new DiscoveryFailure('configuration');
      }
      if (isAuthorizationFailure(error)) {
        throw new DiscoveryFailure('reconnect_required', undefined,
          status === 403 ? 'insufficient_permissions' : 'authorization');
      }
      if (status === 404 && kind === 'metadata') return null;
      if (status === 400 && kind === 'continuation') throw new DiscoveryFailure('pagination_reset');
      if (!retryOnce || retryAt || attempt || kind === 'refresh' || (status !== undefined && status < 500)) {
        throw new DiscoveryFailure('provider_unavailable', retryAt);
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    } finally {
      signal.removeEventListener('abort', onTimeout!);
    }
  }
}
