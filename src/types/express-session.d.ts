import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    googleAuthentication?: {
      userId: string;
      authenticatedAt: number;
    };
    gmailOAuthState?: {
      value: string;
      expiresAt: number;
      popupId?: string;
    };
    calendarOAuthState?: {
      value: string;
      expiresAt: number;
      intent?: 'write';
      connectionId?: string;
      popupId?: string;
    };
  }
}
