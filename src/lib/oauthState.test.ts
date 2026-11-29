import { describe, expect, it } from 'vitest';
import { createOAuthState, matchesOAuthState } from './oauthState.js';

describe('shared OAuth state helpers', () => {
  it('creates unpredictable URL-safe states and compares them safely', () => {
    const first = createOAuthState();
    const second = createOAuthState();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
    expect(matchesOAuthState(first, first)).toBe(true);
    expect(matchesOAuthState(second, first)).toBe(false);
    expect(matchesOAuthState(['not-a-state'], first)).toBe(false);
  });
});
