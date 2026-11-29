import { describe, expect, it } from 'vitest';
import { normalizeSyntheticAccountEmail } from './issueEmailVerificationToken.js';

describe('development verification-token issuer guards', () => {
  it('requires an explicitly configured development environment', () => {
    expect(() =>
      normalizeSyntheticAccountEmail('test@example.test', undefined)
    ).toThrow('explicitly development');
    expect(() =>
      normalizeSyntheticAccountEmail('test@example.test', 'production')
    ).toThrow('explicitly development');
  });

  it('accepts only normalized synthetic .test email addresses', () => {
    expect(
      normalizeSyntheticAccountEmail('  Example.User@Example.Test  ', 'development')
    ).toBe('example.user@example.test');
    expect(() =>
      normalizeSyntheticAccountEmail('parent@example.com', 'development')
    ).toThrow('reserved .test');
    expect(() =>
      normalizeSyntheticAccountEmail(`${'a'.repeat(250)}@example.test`, 'development')
    ).toThrow('reserved .test');
  });
});
