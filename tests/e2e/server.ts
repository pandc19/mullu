/* Empties mullu-e2e and starts the built app on it, exactly as the image does. */
import { freshTestDatabase } from '@mullu/db/testing';
import { fileURLToPath } from 'node:url';
import { appUrl, databaseUrl, port, secret } from './settings';

const path = (relative: string) => fileURLToPath(new URL(`../../${relative}`, import.meta.url));

await (await freshTestDatabase(databaseUrl)).close();
Object.assign(process.env, {
  DATABASE_URL: databaseUrl,
  APP_URL: appUrl,
  BETTER_AUTH_SECRET: secret,
  PORT: String(port),
  WEB_DIR: path('apps/app/dist'),
  MIGRATIONS_DIR: path('packages/db/migrations'),
});
await import(path('apps/api/dist/server.mjs'));
