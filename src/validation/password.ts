export const minimumPasswordLength = 8;
export const maximumPasswordLength = 32;

export function getPasswordValidationError(value: unknown): string | undefined {
  if (typeof value !== 'string') return 'Must be a string.';

  const errors: string[] = [];
  const length = Array.from(value).length;
  if (length < minimumPasswordLength || length > maximumPasswordLength) {
    errors.push(`Must be between ${minimumPasswordLength} and ${maximumPasswordLength} characters.`);
  }
  if (!/\p{L}/u.test(value)) errors.push('Must include at least one letter.');
  if (!/\p{Nd}/u.test(value)) errors.push('Must include at least one number.');
  if (!/[\p{P}\p{S}]/u.test(value)) {
    errors.push('Must include at least one special character.');
  }

  return errors.length > 0 ? errors.join(' ') : undefined;
}
