import type { ManualSourceKind } from '../models/Source.js';

export const manualSourceLimits = { note: 5000, typed_document: 50000, title: 200 };
const allowedFields = new Set(['kind', 'title', 'text', 'submissionApproved']);

export interface ManualSourceInput {
  kind: ManualSourceKind;
  title?: string;
  text: string;
  submissionApproved: true;
}

export interface SourcePage {
  limit: number;
  cursor?: { createdAt: Date; id: string };
}

type Validation<T> =
  | { success: true; value: T }
  | { success: false; errors: Record<string, string> };

function textError(value: unknown, limit: number): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return 'Must be a non-empty string.';
  if (/\p{Surrogate}/u.test(value)) return 'Must contain valid Unicode.';
  if (Array.from(value).length > limit) return `Must be at most ${limit} Unicode code points.`;
}

export function validateManualSource(body: unknown): Validation<ManualSourceInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (Object.keys(body).some((field) => !allowedFields.has(field))) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }
  const { kind, text, title, submissionApproved } = body as Record<string, unknown>;
  const errors: Record<string, string> = {};
  if (kind !== 'note' && kind !== 'typed_document') {
    errors.kind = 'Must be note or typed_document.';
  } else {
    const error = textError(text, manualSourceLimits[kind]);
    if (error) errors.text = error;
  }
  if (title !== undefined) {
    const error = textError(title, manualSourceLimits.title);
    if (error) errors.title = error;
  }
  if (submissionApproved !== true) {
    errors.submissionApproved = 'Explicit approval is required for this submission.';
  }
  if (Object.keys(errors).length) return { success: false, errors };
  return { success: true, value: body as ManualSourceInput };
}

export function validateSourcePage(query: Record<string, unknown>): Validation<SourcePage> {
  if (Object.keys(query).some((key) => key !== 'limit' && key !== 'cursor')) {
    return { success: false, errors: { query: 'Unexpected query parameters.' } };
  }
  const { limit = '20', cursor } = query;
  if (typeof limit !== 'string' || !/^([1-9]|[1-4]\d|50)$/.test(limit)) {
    return { success: false, errors: { limit: 'Must be an integer from 1 to 50.' } };
  }
  const page: SourcePage = { limit: Number(limit) };
  if (cursor !== undefined) {
    const invalid = { success: false, errors: { cursor: 'Invalid source cursor.' } } as const;
    if (typeof cursor !== 'string' || !/^[\w-]{1,64}$/.test(cursor)) return invalid;
    const bytes = Buffer.from(cursor, 'base64url');
    const match = /^(\d{1,13}):([a-f\d]{24})$/.exec(bytes.toString());
    if (!match || bytes.toString('base64url') !== cursor) return invalid;
    page.cursor = { createdAt: new Date(Number(match[1])), id: match[2] };
  }
  return { success: true, value: page };
}
