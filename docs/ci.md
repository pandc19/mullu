# CI

`comprobify-erp` is the reference for good practice. We take what fits a small app on a shared server and leave the rest out.

## What runs

`.github/workflows/ci.yml`, on every pull request and on `main`:

| Job | What |
|---|---|
| What changed | A change to docs only skips the other two |
| Lint, types, unit, integration, audit | ESLint, Prettier, TypeScript, both Vitest suites on PostgreSQL 18, and known vulnerabilities rated high or critical |
| End to end | Playwright on the built app, that the committed prototype matches its source, and that the Docker image builds, starts and answers |

Dependabot proposes updates on Mondays, two weeks after each release. It leaves Expo, React and React Native alone, because Expo decides which versions work together.

There are no secrets in CI. Its database is empty, lives for one run and accepts connections without a password. The password in `.env.example` and `scripts/setup-db.sh` is for the local container only. Staging and production get their own, kept in Coolify and never in git.

## Protection

The repository is public for now. These settings live in GitHub, not in the code.

**`main`** (ruleset `main`, nobody can bypass it, the owner included):

- Changes arrive only through a pull request, merged by squash. No approval is required, since there is one developer.
- The three jobs must pass, on a branch that is up to date with `main`.
- Review comments must be resolved.
- It can't be deleted or force-pushed.

**`staging`** (ruleset `staging`): it can't be deleted or force-pushed.

**Workflows:**

- Only actions made by GitHub can run. A new one from elsewhere must be allowed in Settings first.
- Workflows can only read the repository, and can't approve pull requests.
- A pull request from anyone outside needs the owner's approval before its checks run.

**Secrets:** GitHub scans for them and refuses a push that contains a known kind.

If the repository becomes private again on the free plan, GitHub stops applying the ruleset.

## Compared with comprobify-erp

| There | Here | Why |
|---|---|---|
| `ci.yml` | Adapted | One job for unit and integration, because both take seconds. End to end also runs on pull requests |
| Docker image build | Adapted | Built and started once in the end-to-end job. Nothing is pushed: Coolify builds its own |
| `main.yml`, `deploy-staging.yml`, `deploy.yml` | No | Coolify deploys the `staging` branch, which `pnpm deploy:staging` moves ([Git flow](deployment.md#git-flow)) |
| `infrastructure.yml`, `infrastructure-job.yml` | No | The droplet and its database belong to `shared-infra` |
| `docs.yml` | No | There is no public docs site |
| `production.yml` | When production is decided | Its release by tag and approval step are worth copying |
| Dependabot | Adapted | Fewer libraries to handle separately |
