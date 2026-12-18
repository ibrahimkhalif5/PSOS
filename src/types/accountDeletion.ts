export const accountDeletionReasonOptions = [
  'not_using_service',
  'privacy_concerns',
  'technical_issues',
  'too_many_notifications',
  'other'
] as const;

export type AccountDeletionReason =
  (typeof accountDeletionReasonOptions)[number];

export const accountDeletionScopeOptions = ['account', 'household'] as const;

export type AccountDeletionScope = (typeof accountDeletionScopeOptions)[number];

export const accountDeletionRecentAuthenticationWindowMs = 5 * 60 * 1_000;
