import { serve } from '@hono/node-server';
import { connect, runMigrations } from '@mullu/db';
import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { readConfig } from './config.ts';

const config = readConfig();
// A failed migration stops here, and Coolify keeps the previous version running.
await runMigrations(config.DATABASE_URL, config.MIGRATIONS_DIR);

const { db, close } = connect(config.DATABASE_URL);
const auth = createAuth({ db, secret: config.BETTER_AUTH_SECRET, appUrl: config.APP_URL });
const app = createApp({ db, auth, appUrl: config.APP_URL, webDir: config.WEB_DIR });
const server = serve({ fetch: app.fetch, port: config.PORT }, ({ port }) =>
  console.log(`Mullu is listening on port ${port}`),
);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    server.close(() => void close().then(() => process.exit(0)));
    // Browsers keep connections open; don't let one hold up a deploy.
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
