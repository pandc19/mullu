# CI

`comprobify-erp` is the reference for good practice. We take what fits a small app on a shared server and leave the rest out.

## What runs

`.github/workflows/ci.yml`, on every pull request and on `main`:

| Job | What |
|---|---|
| What changed | A change to docs only skips the other two |
| Lint, types, unit, integration, audit | ESLint, Prettier, TypeScript, both Vitest suites on PostgreSQL 18, and known vulnerabilities rated high or critical |
| End to end | Playwright, and that the committed prototype matches its source |

Dependabot proposes updates on Mondays, two weeks after each release.

There are no secrets in CI. Its database is empty, lives for one run and accepts connections without a password. The password in `.env.example` and `scripts/setup-db.sh` is for the local container only. Staging and production get their own, kept in Coolify and never in git.

## Compared with comprobify-erp

| There | Here | Why |
|---|---|---|
| `ci.yml` | Adapted | Also runs everything on `main`: GitHub's free plan has no branch protection for private repositories |
| Docker image build | Phase 1 | There is no image yet |
| `main.yml`, `deploy-staging.yml`, `deploy.yml` | No | Coolify deploys `main` to the shared droplet, as in `poketrain` |
| `infrastructure.yml`, `infrastructure-job.yml` | No | The droplet and its database belong to `shared-infra` |
| `docs.yml` | No | There is no public docs site |
| `production.yml` | When production is decided | Its release by tag and approval step are worth copying |
| Dependabot | Adapted | Fewer libraries to handle separately |
