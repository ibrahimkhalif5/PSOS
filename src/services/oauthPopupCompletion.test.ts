import { describe, expect, it } from 'vitest';
import {
  createOAuthCallbackPageHtml,
  isValidOAuthPopupId
} from './oauthPopupCompletion.js';

const popupId = '123e4567-e89b-42d3-a456-426614174000';

describe('shared OAuth callback completion page', () => {
  it('sends only correlated completion metadata to the exact frontend origin', () => {
    const html = createOAuthCallbackPageHtml(
      {
        provider: 'gmail',
        intent: 'connect',
        status: 'success',
        popupId
      },
      'https://parentsos.example',
      'test-nonce'
    );

    expect(html).toContain('window.opener.postMessage(result, targetOrigin)');
    expect(html).toContain('"https://parentsos.example"');
    expect(html).toContain('"flowId":"123e4567-e89b-42d3-a456-426614174000"');
    expect(html).toContain('/oauth/popup-complete?flowId=123e4567-e89b-42d3-a456-426614174000');
    expect(html).toContain('window.location.replace(popupBridgeUrl)');
    expect(html).toContain('nonce="test-nonce"');
    expect(html).not.toContain('postMessage(result, "*")');
    expect(html).not.toContain('access_token');
    expect(html).not.toContain('refresh_token');
    expect(html).not.toContain('"authorization-code"');
    expect(html).not.toContain('{"data"');
  });

  it('returns same-tab failures with a safe code and success without a forgeable success query', () => {
    const failure = createOAuthCallbackPageHtml(
      {
        provider: 'calendar',
        intent: 'write',
        status: 'failure',
        code: 'CALENDAR_WRITE_SCOPE_MISSING'
      },
      'https://parentsos.example',
      'failure-nonce'
    );
    const success = createOAuthCallbackPageHtml(
      {
        provider: 'gmail',
        intent: 'connect',
        status: 'success'
      },
      'https://parentsos.example',
      'success-nonce'
    );

    expect(failure).toContain('https://parentsos.example/parent/calendar?');
    expect(failure).toContain('oauthStatus=failure');
    expect(failure).toContain('oauthCode=CALENDAR_WRITE_SCOPE_MISSING');
    expect(failure).toContain('window.location.replace(returnUrl)');
    expect(success).toContain('https://parentsos.example/parent/accounts');
    expect(success).not.toContain('oauthStatus=success');
  });

  it('rejects invalid popup identifiers and token-like error codes', () => {
    expect(isValidOAuthPopupId(popupId)).toBe(true);
    expect(isValidOAuthPopupId('invalid-id')).toBe(false);
    const html = createOAuthCallbackPageHtml(
      {
        provider: 'gmail',
        intent: 'connect',
        status: 'failure',
        code: 'access_token_secret',
        popupId: 'invalid-id'
      },
      'https://parentsos.example',
      'error-nonce'
    );
    expect(html).not.toContain('access_token_secret');
    expect(html).not.toContain('"flowId":');
  });
});
