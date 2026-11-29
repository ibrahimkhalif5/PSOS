import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
    gmailOAuthState?: {
      value: string;
      expiresAt: number;
    };
    calendarOAuthState?: {
      value: string;
      expiresAt: number;
    };
  }
}
