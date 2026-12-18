import type { Request, Response } from 'express';

export type OAuthPopupProvider = 'gmail' | 'calendar';

export function sendOAuthPopupSuccess(
  req: Request,
  res: Response,
  provider: OAuthPopupProvider,
  apiResponse: unknown
) {
  const accept = req.get('accept')?.toLowerCase() ?? '';
  if (!accept.includes('text/html')) {
    return res.status(200).json(apiResponse);
  }

  const providerName = provider === 'gmail' ? 'Gmail' : 'Google Calendar';
  return res
    .status(200)
    .type('html')
    .send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${providerName} connected - ParentSOS</title>
    <style>
      body { font: 16px system-ui, sans-serif; margin: 3rem auto; max-width: 32rem; padding: 0 1.5rem; color: #253b3a; }
      button { border: 0; border-radius: .5rem; background: #548b96; color: white; cursor: pointer; font: inherit; margin-top: 1rem; padding: .7rem 1rem; }
    </style>
  </head>
  <body>
    <h1>${providerName} connected</h1>
    <p>Your account is connected. This window should close automatically.</p>
    <button type="button" onclick="window.close()">Close window</button>
    <script>window.close();</script>
  </body>
</html>`);
}
