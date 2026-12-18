import { describe, expect, it } from 'vitest';
import {
  createOAuthCallbackPageHtml,
  isValidOAuthPopupId
} from './oauthCallbackPage.js';

const popupId = '123e4567-e89b-42d3-a456-426614174000';

describe('shared OAuth callback completion page', () => {
  it('posts only safe completion metadata to the configured frontend origin and closes the popup', () => {
    const html = createOAuthCallbackPageHtml(
      {
        provider: 'gmail',
        intent: 'connect',
        status: 'success',
        popupId
      },
      'https://parentsos.example'
    );

    expect(html).toContain('window.opener.postMessage(result, targetOrigin)');
    expect(html).toContain('"https://parentsos.example"');
    expect(html).toContain('window.close()');
    expect(html).toContain('"flowId":"123e4567-e89b-42d3-a456-426614174000"');
    expect(html).toContain('/oauth/popup-complete?flowId=123e4567-e89b-42d3-a456-426614174000');
    expect(html).toContain('Authorization complete');
    expect(html).toContain('window.location.replace(popupBridgeUrl)');
    expect(html).not.toContain('postMessage(result, "*")');
    expect(html).not.toContain('access_token');
    expect(html).not.toContain('refresh_token');
    expect(html).not.toContain('"data"');
    expect(html).not.toContain('window.name ===');
  });

  it('returns same-tab users to the appropriate app route with a failure result, not JSON', () => {
    const html = createOAuthCallbackPageHtml(
      {
        provider: 'calendar',
        intent: 'write',
        status: 'failure',
        code: 'CALENDAR_WRITE_SCOPE_MISSING'
      },
      'https://parentsos.example'
    );

    expect(html).toContain('window.location.replace(returnUrl)');
    expect(html).toContain('https://parentsos.example/parent/calendar?');
    expect(html).toContain('oauthStatus=failure');
    expect(html).toContain('oauthCode=CALENDAR_WRITE_SCOPE_MISSING');
    expect(html).toContain('Authorization could not be completed');
    expect(html).not.toContain('{"error"');
  });

  it('returns same-tab success to the integration page without a client-forgeable success flag', () => {
    const html = createOAuthCallbackPageHtml(
      {
        provider: 'gmail',
        intent: 'connect',
        status: 'success'
      },
      'https://parentsos.example'
    );

    expect(html).toContain('https://parentsos.example/parent/accounts');
    expect(html).not.toContain('oauthStatus=success');
  });

  it('allows only UUID v4 popup correlation IDs', () => {
    expect(isValidOAuthPopupId(popupId)).toBe(true);
    expect(isValidOAuthPopupId('not-a-popup-id')).toBe(false);
    expect(isValidOAuthPopupId(['not-a-popup-id'])).toBe(false);
  });
});
