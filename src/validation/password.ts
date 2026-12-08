export const minimumPasswordLength = 8;
export const maximumPasswordLength = 32;

export function isValidPassword(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const length = Array.from(value).length;
  return length >= minimumPasswordLength && length <= maximumPasswordLength;
}
