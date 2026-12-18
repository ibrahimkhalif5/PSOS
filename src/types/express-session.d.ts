import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    authenticatedAt?: number;
    gmailOAuthState?: {
      value: string;
      expiresAt: number;
    };
    calendarOAuthState?: {
      value: string;
      expiresAt: number;
      intent?: 'write';
      connectionId?: string;
    };
  }
}
