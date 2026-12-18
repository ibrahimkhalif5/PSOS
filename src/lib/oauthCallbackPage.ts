import type { Response } from 'express';
import { getAuthorizedFrontendOrigin } from '../config/env.js';

export type OAuthCallbackProvider = 'gmail' | 'calendar';
export type OAuthCallbackIntent = 'connect' | 'write';

export interface OAuthCallbackResult {
  provider: OAuthCallbackProvider;
  intent: OAuthCallbackIntent;
  status: 'success' | 'failure';
  code?: string;
  popupId?: string;
}

const popupIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidOAuthPopupId(value: unknown): value is string {
  return typeof value === 'string' && popupIdPattern.test(value);
}

export function setOAuthPopupResponsePolicy(response: Response): void {
  response.set('Cross-Origin-Opener-Policy', 'unsafe-none');
}

function safeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function createOAuthCallbackPageHtml(
  result: OAuthCallbackResult,
  frontendOrigin = getAuthorizedFrontendOrigin()
): string {
  const safeCode =
    typeof result.code === 'string' && /^[A-Z0-9_]{1,100}$/.test(result.code)
      ? result.code
      : undefined;
  const safePopupId = isValidOAuthPopupId(result.popupId)
    ? result.popupId
    : undefined;
  const returnPath =
    result.provider === 'calendar' && result.intent === 'write'
      ? '/parent/calendar'
      : '/parent/accounts';
  const returnUrl = new URL(returnPath, frontendOrigin);
  const popupBridgeUrl = new URL('/oauth/popup-complete', frontendOrigin);
  if (result.status === 'failure') {
    returnUrl.searchParams.set('oauthProvider', result.provider);
    returnUrl.searchParams.set('oauthStatus', result.status);
    returnUrl.searchParams.set('oauthIntent', result.intent);
    if (safeCode) returnUrl.searchParams.set('oauthCode', safeCode);
  }
  if (safePopupId) {
    popupBridgeUrl.searchParams.set('flowId', safePopupId);
    popupBridgeUrl.searchParams.set('provider', result.provider);
    popupBridgeUrl.searchParams.set('intent', result.intent);
    popupBridgeUrl.searchParams.set('status', result.status);
    if (safeCode) popupBridgeUrl.searchParams.set('code', safeCode);
  }

  const message = {
    type: 'parentsos:oauth-callback',
    provider: result.provider,
    intent: result.intent,
    status: result.status,
    code: safeCode,
    flowId: safePopupId
  };
  const isSuccess = result.status === 'success';
  const callbackMessage = safeScriptJson(message);
  const trustedOrigin = safeScriptJson(frontendOrigin);
  const safeReturnUrl = safeScriptJson(returnUrl.toString());
  const safePopupBridgeUrl = safePopupId
    ? safeScriptJson(popupBridgeUrl.toString())
    : 'null';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="referrer" content="no-referrer">
    <title>ParentSOS authorization ${isSuccess ? 'complete' : 'incomplete'}</title>
    <style>
      body{margin:0;padding:24px;background:#f7f8f5;color:#343733;font:16px/1.5 system-ui,sans-serif}
      main{max-width:440px;margin:12vh auto;padding:28px;border:1px solid #e4e5df;border-radius:14px;background:#fff;box-shadow:0 12px 36px #2222}
      h1{margin:0 0 8px;font-size:22px}p{color:#62665e}
      a{color:#287982;font-weight:700}
      #fallback[hidden]{display:none}
    </style>
  </head>
  <body>
    <main>
      <h1>${isSuccess ? 'Authorization complete' : 'Authorization could not be completed'}</h1>
      <p>${isSuccess ? 'ParentSOS is updating your connection. This window will close automatically.' : 'No credentials were shared with this page. Return to ParentSOS to review the status and try again if needed.'}</p>
      <p id="fallback" hidden><a href="${escapeHtmlAttribute(returnUrl.toString())}">Return to ParentSOS</a></p>
    </main>
    <script>
      (() => {
        const result = ${callbackMessage};
        const targetOrigin = ${trustedOrigin};
        const returnUrl = ${safeReturnUrl};
        const popupBridgeUrl = ${safePopupBridgeUrl};
        const fallback = document.getElementById('fallback');
        const showFallback = () => { fallback.hidden = false; };
        let openerAvailable = false;
        try {
          openerAvailable = Boolean(window.opener && !window.opener.closed);
        } catch {
          // A provider or COOP boundary may make the opener unavailable.
        }

        if (openerAvailable && result.flowId) {
          try {
            window.opener.postMessage(result, targetOrigin);
            window.close();
            window.setTimeout(() => {
              if (!window.closed && popupBridgeUrl) {
                window.location.replace(popupBridgeUrl);
              } else if (!window.closed) {
                showFallback();
              }
            }, 1000);
            return;
          } catch {
            // Fall through to the safe return link.
          }
        }

        if (popupBridgeUrl) {
          window.location.replace(popupBridgeUrl);
          return;
        }

        window.location.replace(returnUrl);
      })();
    </script>
  </body>
</html>`;
}

export function sendOAuthCallbackPage(
  response: Response,
  result: OAuthCallbackResult,
  statusCode = 200
) {
  response.set({
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'unsafe-none'
  });
  return response
    .status(statusCode)
    .type('html')
    .send(createOAuthCallbackPageHtml(result));
}

export function sendOAuthCallbackFailure(
  response: Response,
  provider: OAuthCallbackProvider,
  intent: OAuthCallbackIntent,
  code: string,
  statusCode: number,
  popupId?: string
) {
  return sendOAuthCallbackPage(
    response,
    {
      provider,
      intent,
      status: 'failure',
      code,
      ...(isValidOAuthPopupId(popupId) ? { popupId } : {})
    },
    statusCode
  );
}

export function sendOAuthCallbackSuccess(
  response: Response,
  provider: OAuthCallbackProvider,
  intent: OAuthCallbackIntent,
  popupId?: string
) {
  return sendOAuthCallbackPage(
    response,
    {
      provider,
      intent,
      status: 'success',
      ...(isValidOAuthPopupId(popupId) ? { popupId } : {})
    },
    200
  );
}
