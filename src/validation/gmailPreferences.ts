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

export function validateGmailPreferencesInput(
  body: unknown
): GmailValidation<GmailPreferencesInput> {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (
    Object.keys(body).some(
      (field) => field !== 'senderEmails' && field !== 'labelIds'
    )
  ) {
    return {
      success: false,
      errors: { body: 'Unexpected fields are not allowed.' }
    };
  }

  const errors: Record<string, string> = {};
  const senderEmails: string[] = [];
  const labelIds: string[] = [];

  if (!Array.isArray(body.senderEmails)) {
    errors.senderEmails = 'Must be an array of email addresses.';
  } else if (body.senderEmails.length > MAX_GMAIL_PREFERENCE_SELECTIONS) {
    errors.senderEmails = `Must contain no more than ${MAX_GMAIL_PREFERENCE_SELECTIONS} addresses.`;
  } else {
    for (const [index, value] of body.senderEmails.entries()) {
      if (
        typeof value !== 'string' ||
        value.trim().length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
      ) {
        errors[`senderEmails[${index}]`] = 'Must be a valid email address.';
        continue;
      }
      const email = value.trim().toLowerCase();
      if (!senderEmails.includes(email)) senderEmails.push(email);
    }
  }

  if (!Array.isArray(body.labelIds)) {
    errors.labelIds = 'Must be an array of Gmail label IDs.';
  } else if (body.labelIds.length > MAX_GMAIL_PREFERENCE_SELECTIONS) {
    errors.labelIds = `Must contain no more than ${MAX_GMAIL_PREFERENCE_SELECTIONS} labels.`;
  } else {
    for (const [index, value] of body.labelIds.entries()) {
      if (
        typeof value !== 'string' ||
        value.length > 255 ||
        !/^[A-Za-z0-9_-]+$/.test(value)
      ) {
        errors[`labelIds[${index}]`] = 'Must be a valid Gmail label ID.';
        continue;
      }
      if (!labelIds.includes(value)) labelIds.push(value);
    }
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }
  return { success: true, value: { senderEmails, labelIds } };
}
