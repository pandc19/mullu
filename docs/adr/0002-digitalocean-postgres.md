# ADR-0002: Own API with PostgreSQL, tested on the shared droplet

Status: Accepted | Date: 2026-12-30

Accepted by the owner for the test deployment. Production hosting is deliberately undecided.

## Context

The data is relational and must stay consistent. The app needs an API, sign-in, scheduled jobs and tenant isolation.

The owner already runs a DigitalOcean droplet, `shared-apps-1`, managed by Coolify and described in the `shared-infra` repository. It hosts several apps and one `shared-postgres` (PostgreSQL 18) with a database and role per app and daily backups to Spaces. The `poketrain` app is the reference for how an app is built and deployed there.

## Decision

- **API:** Node.js with Hono. **Sign-in:** Better Auth inside the API, with users in our database.
- **Test deployment:** the shared droplet, following `poketrain`: Dockerfile build in Coolify, migrations on start, health check, automatic deploy from `main`.
- **One container:** the API also serves the exported web app and runs the scheduled jobs. The droplet has 1 vCPU and 1 GB of RAM shared by every app.
- **Tools:** pnpm workspaces and Drizzle, chosen by the owner over the npm and Prisma used in `poketrain`. The deployment pattern, Vitest and git flow stay the same.
- **Portable:** configuration comes only from environment variables, so production can move without code changes.

All reads and writes go through the API. The app never connects to the database.

## Alternatives

- **Supabase:** bundles sign-in, storage and database access, but we would bypass much of it, and it is another platform.
- **DigitalOcean Managed PostgreSQL now:** stronger recovery options from about $15 a month, not needed for testing.
- **Separate web, API and worker containers:** cleaner separation, but more memory and three deployments to manage.
- **Cloudflare Workers with D1:** D1 is SQLite, without row-level security or deferred constraints.

## Consequences

- No new infrastructure or hosting cost for testing.
- All apps share memory, disk and failures. A heavy build here can slow the others.
- Backups are daily, so a failure can lose up to a day of entries.
- Running jobs inside the API requires a database lock, because old and new containers overlap during a deploy.

## Choosing production later

Decide before relying on the app as the only record of real finances, and certainly before there are outside users. Compare staying on the droplet, a larger or dedicated droplet, and managed PostgreSQL on: acceptable data loss, recovery time, isolation from other apps, memory headroom, and cost.
