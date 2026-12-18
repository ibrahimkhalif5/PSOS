import {
  accountDeletionReasonOptions,
  accountDeletionScopeOptions,
  type AccountDeletionReason,
  type AccountDeletionScope
} from '../types/accountDeletion.js';

export interface AccountDeletionRequestInput {
  confirmDeletion: true;
  scope: AccountDeletionScope;
  reason: AccountDeletionReason;
  currentPassword?: string;
}

export type AccountDeletionRequestValidation =
  | { success: true; value: AccountDeletionRequestInput }
  | { success: false; errors: Record<string, string> };

function isOneOf<T extends readonly string[]>(
  value: unknown,
  options: T
): value is T[number] {
  return typeof value === 'string' && options.some((option) => option === value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateAccountDeletionRequestInput(
  input: unknown
): AccountDeletionRequestValidation {
  if (!isRecord(input)) {
    return { success: false, errors: { body: 'Request body must be an object.' } };
  }

  const allowedFields = new Set([
    'confirmDeletion',
    'scope',
    'reason',
    'currentPassword'
  ]);
  if (Object.keys(input).some((field) => !allowedFields.has(field))) {
    return {
      success: false,
      errors: { body: 'Unexpected account deletion fields are not allowed.' }
    };
  }

  const errors: Record<string, string> = {};
  const scope = input.scope;
  const reason = input.reason;
  const validScope = isOneOf(scope, accountDeletionScopeOptions) ? scope : undefined;
  const validReason = isOneOf(reason, accountDeletionReasonOptions)
    ? reason
    : undefined;
  const currentPassword = input.currentPassword;
  const validCurrentPassword =
    typeof currentPassword === 'string' ? currentPassword : undefined;
  if (input.confirmDeletion !== true) {
    errors.confirmDeletion = 'Explicit deletion confirmation is required.';
  }
  if (validScope === undefined) {
    errors.scope = 'Select a valid deletion scope.';
  }
  if (validReason === undefined) {
    errors.reason = 'Select a valid deletion reason.';
  }
  if (
    currentPassword !== undefined &&
    (typeof currentPassword !== 'string' ||
      currentPassword.length === 0 ||
      currentPassword.length > 1_024)
  ) {
    errors.currentPassword =
      'Current password must be a non-empty string within the supported length.';
  }
  if (
    Object.keys(errors).length > 0 ||
    validScope === undefined ||
    validReason === undefined
  ) {
    return { success: false, errors };
  }

  return {
    success: true,
    value: {
      confirmDeletion: true,
      scope: validScope,
      reason: validReason,
      ...(validCurrentPassword === undefined
        ? {}
        : { currentPassword: validCurrentPassword })
    }
  };
}
