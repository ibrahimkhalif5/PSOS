import {
  familyMemberRelationships,
  type FamilyMemberRelationship
} from '../models/FamilyMember.js';

export interface CreateFamilyMemberInput {
  name: string;
  nickname?: string;
  relationship?: FamilyMemberRelationship;
  school?: string;
}

export interface UpdateFamilyMemberInput {
  name?: string;
  nickname?: string | null;
  relationship?: FamilyMemberRelationship | null;
  school?: string | null;
}

export type FamilyMemberValidation<T> =
  | { success: true; value: T }
  | { success: false; errors: Record<string, string> };

const inputFields = ['name', 'nickname', 'relationship', 'school'] as const;
const allowedFields = new Set<string>(inputFields);
const relationshipValues = new Set<string>(familyMemberRelationships);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasUnexpectedFields(body: Record<string, unknown>): boolean {
  return Object.keys(body).some((field) => !allowedFields.has(field));
}

function isRelationship(value: string): value is FamilyMemberRelationship {
  return relationshipValues.has(value);
}

export function validateCreateFamilyMemberInput(
  body: unknown
): FamilyMemberValidation<CreateFamilyMemberInput> {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (hasUnexpectedFields(body)) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }

  const errors: Record<string, string> = {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name) errors.name = 'Must be a non-empty string.';

  const value: CreateFamilyMemberInput = { name };
  for (const field of ['nickname', 'school'] as const) {
    if (!(field in body)) continue;
    if (typeof body[field] !== 'string') {
      errors[field] = 'Must be a string.';
      continue;
    }

    const normalized = body[field].trim();
    if (normalized) value[field] = normalized;
  }

  if ('relationship' in body) {
    if (
      typeof body.relationship !== 'string' ||
      !isRelationship(body.relationship)
    ) {
      errors.relationship = 'Must be a supported relationship category.';
    } else {
      value.relationship = body.relationship;
    }
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, value };
}

export function validateUpdateFamilyMemberInput(
  body: unknown
): FamilyMemberValidation<UpdateFamilyMemberInput> {
  if (!isRecord(body)) {
    return { success: false, errors: { body: 'Must be a JSON object.' } };
  }
  if (hasUnexpectedFields(body)) {
    return { success: false, errors: { body: 'Unexpected fields are not allowed.' } };
  }
  if (Object.keys(body).length === 0) {
    return { success: false, errors: { body: 'At least one field is required.' } };
  }

  const errors: Record<string, string> = {};
  const value: UpdateFamilyMemberInput = {};

  if ('name' in body) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name) errors.name = 'Must be a non-empty string.';
    else value.name = name;
  }

  for (const field of ['nickname', 'school'] as const) {
    if (!(field in body)) continue;
    const rawValue = body[field];
    if (rawValue === null) {
      value[field] = null;
    } else if (typeof rawValue !== 'string') {
      errors[field] = 'Must be a string or null.';
    } else {
      const normalized = rawValue.trim();
      value[field] = normalized || null;
    }
  }

  if ('relationship' in body) {
    const relationship = body.relationship;
    if (relationship === null) {
      value.relationship = null;
    } else if (
      typeof relationship !== 'string' ||
      !isRelationship(relationship)
    ) {
      errors.relationship = 'Must be a supported relationship category or null.';
    } else {
      value.relationship = relationship;
    }
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, value };
}
