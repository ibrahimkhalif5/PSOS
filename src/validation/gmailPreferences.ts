export const DEFAULT_GMAIL_SENDER_PAGE_SIZE = 25;
export const MAX_GMAIL_SENDER_PAGE_SIZE = 50;
export const MAX_GMAIL_SEARCH_LENGTH = 100;
export const MAX_GMAIL_PREFERENCE_SELECTIONS = 100;

export interface GmailSenderSearchInput {
  search: string;
  limit: number;
  pageToken?: string;
}

export interface GmailPreferencesInput {
  senderEmails: string[];
  labelIds: string[];
  blockedSenderEmails?: string[];
  blockedLabelIds?: string[];
}

export type GmailValidation<T> =
  | { success: true; value: T }
  | { success: false; errors: Record<string, string> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateGmailSearchTerm(
  value: unknown
): GmailValidation<string> {
  if (value === undefined) return { success: true, value: '' };
  if (typeof value !== 'string') {
    return { success: false, errors: { search: 'Must be a string.' } };
  }

  const search = value.trim();
  if (search.length > MAX_GMAIL_SEARCH_LENGTH) {
    return {
      success: false,
      errors: {
        search: `Must be at most ${MAX_GMAIL_SEARCH_LENGTH} characters.`
      }
    };
  }
  return { success: true, value: search };
}

export function validateGmailSenderSearchInput(
  input: unknown
): GmailValidation<GmailSenderSearchInput> {
  if (!isRecord(input)) {
    return { success: false, errors: { query: 'Must be a valid query.' } };
  }
  const search = validateGmailSearchTerm(input.search);
  if (!search.success) return search;

  let limit = DEFAULT_GMAIL_SENDER_PAGE_SIZE;
  if (input.limit !== undefined) {
    if (
      typeof input.limit !== 'string' ||
      !/^[1-9]\d*$/.test(input.limit)
    ) {
      return {
        success: false,
        errors: { limit: 'Must be a positive whole number.' }
      };
    }
    limit = Number(input.limit);
    if (!Number.isSafeInteger(limit) || limit > MAX_GMAIL_SENDER_PAGE_SIZE) {
      return {
        success: false,
        errors: {
          limit: `Must not exceed ${MAX_GMAIL_SENDER_PAGE_SIZE}.`
        }
      };
    }
  }

  let pageToken: string | undefined;
  if (input.pageToken !== undefined) {
    if (
      typeof input.pageToken !== 'string' ||
      input.pageToken.length > 2_048 ||
      !/^[\x21-\x7e]*$/.test(input.pageToken)
    ) {
      return {
        success: false,
        errors: { pageToken: 'Must be a valid Gmail page token.' }
      };
    }
    pageToken = input.pageToken || undefined;
  }

  return {
    success: true,
    value: { search: search.value, limit, pageToken }
  };
}

// Accept one bare ASCII mailbox. Never extract an address from a display name or list.
export function normalizeGmailMailbox(value: unknown): string | null {
  if (typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) return null;
  const address = value.trim();
  const [local, domain, extra] = address.split('@');
  if (!local || !domain || extra !== undefined || address.length > 254 || local.length > 64 ||
      !local.split('.').every(part => /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+$/.test(part)) ||
      !domain.includes('.') || !domain.split('.').every(part =>
        /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(part))) return null;
  return address.toLowerCase();
}

export function isGmailLabelId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,255}$/.test(value);
}

export function validateGmailPreferencesInput(body: unknown): GmailValidation<GmailPreferencesInput> {
  const fields = ['senderEmails', 'labelIds', 'blockedSenderEmails', 'blockedLabelIds'] as const;
  if (!isRecord(body) || Object.keys(body).some(field => !fields.some(key => key === field))) {
    return { success: false, errors: { body: 'Only Gmail preference fields are allowed.' } };
  }
  const value: GmailPreferencesInput = { senderEmails: [], labelIds: [] };
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const input = body[field];
    if (input === undefined && field.startsWith('blocked')) continue;
    if (!Array.isArray(input) || input.length > MAX_GMAIL_PREFERENCE_SELECTIONS) {
      errors[field] = `Provide an array of up to ${MAX_GMAIL_PREFERENCE_SELECTIONS} selections.`;
      continue;
    }
    const selections = new Set<string>();
    const sender = field.endsWith('Emails');
    for (const [index, item] of input.entries()) {
      const normalized = sender ? normalizeGmailMailbox(item) : isGmailLabelId(item) ? item : null;
      if (!normalized) {
        errors[`${field}[${index}]`] = sender ? 'Provide a single email address.' : 'Invalid Gmail label ID.';
      } else {
        selections.add(normalized);
      }
    }
    value[field] = [...selections];
  }
  if (value.blockedSenderEmails?.some(email => value.senderEmails.includes(email)) ||
      value.blockedLabelIds?.some(id => value.labelIds.includes(id))) {
    errors.body = 'A source cannot be both approved and blocked.';
  }
  return Object.keys(errors).length ? { success: false, errors } : { success: true, value };
}

export type MonitoringInput =
  | { enabled: false }
  | { enabled: true; monitoringApproved: true; revision: number; policyVersion: string };

export function validateMonitoringInput(body: unknown): MonitoringInput | null {
  if (!isRecord(body)) return null;
  if (body.enabled === false && Object.keys(body).length === 1) return { enabled: false };
  if (Object.keys(body).length !== 4 || body.enabled !== true || body.monitoringApproved !== true ||
      typeof body.revision !== 'number' || !Number.isSafeInteger(body.revision) || body.revision < 0 ||
      typeof body.policyVersion !== 'string' || !body.policyVersion) return null;
  return { enabled: true, monitoringApproved: true, revision: body.revision, policyVersion: body.policyVersion };
}
