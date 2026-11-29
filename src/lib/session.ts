import MongoStore from 'connect-mongo';
import session, { type CookieOptions } from 'express-session';
import {
  config,
  getSessionSecret,
  isProduction
} from '../config/env.js';

const sessionMaxAgeMs = 24 * 60 * 60 * 1_000;
const sessionTtlSeconds = sessionMaxAgeMs / 1_000;

export const sessionCookieName = 'parentsos.sid';

export const sessionCookieOptions = {
  path: '/',
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? 'none' : 'lax'
} satisfies CookieOptions;

export const mongoSessionStore = MongoStore.create({
  mongoUrl: config.MONGODB_URI,
  collectionName: 'sessions',
  ttl: sessionTtlSeconds
});

export const sessionMiddleware = session({
  name: sessionCookieName,
  secret: getSessionSecret(),
  store: mongoSessionStore,
  resave: false,
  saveUninitialized: false,
  proxy: isProduction,
  cookie: {
    ...sessionCookieOptions,
    maxAge: sessionMaxAgeMs
  }
});

export async function closeSessionStore(): Promise<void> {
  await mongoSessionStore.close();
}
