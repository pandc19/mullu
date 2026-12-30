# Deployment (staging)

Status: plan. Nothing is deployed yet.

Staging runs on `shared-apps-1` through Coolify. The general procedure lives in the `shared-infra` repository (`docs/new-app.md` and `docs/new-app-database.md`). This page records only what is specific to this app.

## Overview

```mermaid
flowchart LR
  PR["Pull request<br/>CI check"] --> Main["main"]
  Main -->|"webhook"| Coolify["Coolify builds<br/>the Dockerfile"]
  Coolify --> C["One container<br/>API, web app, jobs"]
  Phone["Phone or browser"] -->|"HTTPS via Cloudflare"| T["Traefik"] --> C
  C --> DB[("shared-postgres<br/>own database and role")]
  DB -->|"daily backup"| S["Spaces"]
```

## Settings

| Setting | Value |
|---|---|
| Domain | `mullu.novaej.com`, covered by the existing wildcard DNS |
| Database / role | `mullu-staging` / `mullu_app`. Quote the name in SQL: `CREATE DATABASE "mullu-staging"` |
| Source | GitHub App (private repository), branch `main` |
| Build pack / port | Dockerfile / 3000 |
| Auto-deploy | On |
| Health check | From the image; Coolify's own check off, as in `poketrain` |

## Environment variables

All are runtime only, with Coolify's **Build Variable** option off.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Connection to `mullu-staging` in `shared-postgres` by container name |
| `APP_URL` | Public address, used by sign-in |
| `BETTER_AUTH_SECRET` | Signs sessions |
| `ANTHROPIC_API_KEY` | Phase 2. The app works without it |

## What this repository must provide

- **Dockerfile:** several stages on `node:24-slim`, running as `node`. It exports the Expo web app and builds the API. pnpm's version is pinned in `package.json`.
- **Build memory:** cap Node's heap at 1 GB, as `poketrain` does. If the web export is too heavy for the droplet, build the image in GitHub Actions and let Coolify pull it.
- **Entrypoint:** runs a small script that applies pending Drizzle migrations, then starts the server. The migration command-line tool is not needed in the image. A failed migration exits, so the previous version keeps serving.
- **`/api/health`:** returns 200 only when the database answers.
- **CI job named `check`:** lint, type check, tests, and database tests against PostgreSQL 18.
- **Compatible migrations:** they run while the old version is still serving, so add first and remove in a later deploy.

## Rules specific to financial data

1. **Registration is closed.** The address is public, so accounts are created by the owner from the command line.
2. **Forced row-level security.** The app's role owns its tables, and PostgreSQL lets owners bypass policies by default. Every tenant table needs `FORCE ROW LEVEL SECURITY`.
3. **One runner for jobs.** Scheduled jobs take a PostgreSQL advisory lock.
4. **No financial data in logs.**
5. **Imports run through the app or an SSH tunnel.** Export files are never copied into the image or repository.

## First deployment

1. Create the GitHub repository as **private**, protect `main`, and require `check`.
2. Give Coolify's GitHub App access to it.
3. Create the role and database, and revoke public access.
4. Add the database to the `shared-postgres` backup schedule, run a backup, and confirm the file in Spaces.
5. Create the application in Coolify with the settings above and deploy.
6. Create the owner's account, then confirm that sign-up is refused.
7. Restore a backup into a scratch database and compare balances.
8. Add the app to the table in `shared-infra/docs/deployment-reference.md`.

Check free memory and disk on the droplet before step 5 (`free -h`, `df -h /`).

## Known limits

- Up to a day of entries can be lost, because backups are daily.
- Moving the droplet back to its intended region replaces it and wipes its databases. Back up and verify first, as described in `shared-infra`.
- Coolify's rollback is disabled on this server. Roll back with a revert and a new deploy. Migrations are not undone.
