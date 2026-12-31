import type { Database } from '@mullu/db';
import { authSchema } from '@mullu/db';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';

export interface AuthOptions {
  db: Database;
  secret: string;
  appUrl: string;
}

const DAY = 24 * 60 * 60;
export const MIN_PASSWORD_LENGTH = 10;

export function createAuth({ db, secret, appUrl }: AuthOptions) {
  const { user, session, account, verification } = authSchema;
  return betterAuth({
    secret,
    baseURL: appUrl,
    trustedOrigins: [appUrl],
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: { user, session, account, verification },
    }),
    // Registration is closed: the owner creates people with `owner.ts` (docs/deployment.md).
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    },
    // Someone who opens the app every few days never has to sign in again.
    session: { expiresIn: 60 * DAY, updateAge: DAY },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: { '/sign-in/email': { window: 60, max: 5 } },
    },
    advanced: {
      cookiePrefix: 'mullu',
      useSecureCookies: appUrl.startsWith('https:'),
      // Cloudflare sets this one, so a visitor can't choose their own address.
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;
