# Deployment (staging)

Status: live, with the owner's real data. Never reset it.

Staging runs on `shared-apps-1` through Coolify. The general procedure lives in the `shared-infra` repository (`docs/new-app.md` and `docs/new-app-database.md`). This page records only what is specific to this app.

## Overview

```mermaid
flowchart LR
  PR["Pull request<br/>CI check"] --> Main["main"]
  Main -->|"pnpm deploy:staging"| Staging["staging branch"]
  Staging -->|"webhook"| Coolify["Coolify builds<br/>the Dockerfile"]
  Coolify --> C["One container<br/>API, web app, jobs"]
  Phone["Phone or browser"] -->|"HTTPS via Cloudflare"| T["Traefik"] --> C
  C --> DB[("shared-postgres<br/>own database and role")]
  DB -->|"daily backup"| S["Spaces"]
```

## Git flow

| Branch | Purpose |
|---|---|
| `type/short-description` | One change, off `main`. Deleted after merging |
| `main` | Finished work. Only through pull requests that pass CI. Merging deploys nothing |
| `staging` | What the server runs. Always a commit of `main`. Nobody commits to it |

```sh
pnpm deploy:staging --check   # what would go out
pnpm deploy:staging           # shows it, asks, and deploys
```

The command refuses a commit whose checks on `main` have not passed, and says when the database changes. It moves the branch forward instead of merging, so `staging` never differs from the `main` that was tested.

- **Urgent fix:** the same path, with a small pull request.
- **Going back:** revert on `main` with a pull request, then deploy. Migrations are not undone.
- **Production, later:** a `production` branch moved the same way, from what `staging` already runs.

## Settings

| Setting | Value |
|---|---|
| Domain | `mullu.novaej.com`, covered by the existing wildcard DNS |
| Database / role | `mullu-staging` / `mullu_app`. Quote the name in SQL: `CREATE DATABASE "mullu-staging"` |
| Source | GitHub App, branch `staging` |
| Build pack / port | Dockerfile / 3000 |
| Auto-deploy | On. Only `staging` triggers it, so merging to `main` deploys nothing |
| Health check | From the image; Coolify's own check off, as in `poketrain` |

## Environment variables

All are runtime only, with Coolify's **Build Variable** option off.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Connection to `mullu-staging` in `shared-postgres` by container name |
| `APP_URL` | `https://mullu.novaej.com`. Sign-in and changes are refused from any other address |
| `BETTER_AUTH_SECRET` | Signs sessions. Make it with `openssl rand -hex 32`; not the local one |
| `ANTHROPIC_API_KEY` | Phase 2. The app works without it |

## What this repository provides

- **Dockerfile:** several stages on `node:24-slim`, running as `node`. It exports the web app and packs the API into single files, so the final image has no `node_modules`. About 270 MB, most of it Node.
- **Build memory:** Node's heap is capped at 1 GB, as in `poketrain`. If the web export is too heavy for the droplet, build the image in GitHub Actions and let Coolify pull it.
- **Memory in use:** about 45 MB idle, with the heap capped at 192 MB.
- **Migrations:** the server applies pending ones before it starts. A failed migration exits, so the previous version keeps serving.
- **`/api/health`:** returns 200 only when the database answers.
- **CI:** every test, and a check that the image builds, starts and answers ([CI](ci.md)).
- **Compatible migrations:** they run while the old version is still serving, so add first and remove in a later deploy.

## Rules specific to financial data

1. **Registration is closed.** The address is public, so accounts are created by the owner from the command line.
2. **Forced row-level security.** The app's role owns its tables, and PostgreSQL lets owners bypass policies by default. Every tenant table needs `FORCE ROW LEVEL SECURITY`.
3. **One runner for jobs.** Scheduled jobs take a PostgreSQL advisory lock.
4. **No financial data in logs.**
5. **Imports run through the app or an SSH tunnel.** Export files are never copied into the image or repository.

## First deployment

1. Done: the GitHub repository exists and `main` is protected ([CI](ci.md)).
2. Give Coolify's GitHub App access to it.
3. Create the role and database, and revoke public access.
4. Add the database to the `shared-postgres` backup schedule, run a backup, and confirm the file in Spaces.
5. Run `pnpm deploy:staging` once, which creates the `staging` branch. Then create the application in Coolify with the settings above and deploy.
6. Create the owner's account from the container's terminal in Coolify: `node create-owner.mjs`. Add `--workspace <id>` to use imported data. Then confirm that sign-up is refused.
7. Restore a backup into a scratch database and compare balances.
8. Add the app to the table in `shared-infra/docs/deployment-reference.md`.

Check free memory and disk on the droplet before step 5 (`free -h`, `df -h /`).

## Moving to another environment

Until there is a production environment, staging holds the owner's real data. Never reset it.

- **With a database dump:** use a backup from Spaces and the restore section of `new-app-database.md`. It keeps everything, sign-in included.
- **With the app's own file:** download it in Settings, open an SSH tunnel to the new database, and run `pnpm backup:restore <file> --commit` with `DATABASE_URL` pointing at it. Then create the owner with `--workspace <id>`. The budget must not exist there yet.

## Running a command on staging data

The database accepts connections only from the droplet, so open an SSH tunnel. Run a backup in Coolify first.

1. On the droplet, get the database container's address: `docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' <pg>`.
2. On the laptop, in a terminal that stays open: `ssh -N -L 5433:<container address>:5432 root@<droplet>`, with the key from `shared-infra`.
3. In another terminal, in this repository. The password is the one in Coolify's `DATABASE_URL`, and this way it stays out of the shell history:

   ```sh
   read -s "PGPASSWORD?Password: "; export PGPASSWORD
   export DATABASE_URL='postgresql://mullu_app@localhost:5433/mullu-staging'
   pnpm import:history data/<export>.xlsx --year 2026 --email <who signs in>
   ```

4. Read the result, and repeat with `--commit`. Then close both terminals.

The command prints the name of the database it uses. Without the `export`, it is the local one.

## Known limits

- Up to a day of entries can be lost, because backups are daily.
- Moving the droplet back to its intended region replaces it and wipes its databases. Back up and verify first, as described in `shared-infra`.
- Coolify's rollback is disabled on this server. Go back as described in [Git flow](#git-flow).
