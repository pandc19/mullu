# Mullu

Personal finance app, phase 1. Start with `docs/PRD.md` and `docs/architecture.md`. Decisions are in `docs/adr/`.

## Rules

- Money is an integer in minor units plus a currency code. Never use floats for money.
- Every transaction's postings sum to zero per currency (`docs/data-model.md`).
- Totals, balances and forecasts are computed by code or SQL. The AI never does the arithmetic and never writes to the ledger without user confirmation (ADR-0005).
- Every tenant table has `workspace_id` and a row-level security policy, with a test proving another workspace cannot read it (ADR-0006).
- Daily entry must stay fast and simple; follow the experience principles in `docs/PRD.md`. No accounting jargon in the interface.
- Recurring changes must preserve history and be reversible (ADR-0007).
- Use pnpm and Drizzle, not npm or Prisma. Follow the sibling repo `../poketrain` for Docker, CI and git flow: branches `type/short-description`, PRs only and opened when the user asks, squash merges, titles `type: short description`. Unlike there, merging to `main` deploys nothing: `pnpm deploy:staging` does, and only the user runs it (`docs/guides/git-flow.md`).
- The test server is small and shared (`docs/deployment.md`). Keep the image and memory use lean.
- Tenant tables need `FORCE ROW LEVEL SECURITY`.
- Databases are named `mullu-<environment>`: `mullu-dev`, `mullu-test` and `mullu-e2e` (automated tests only, wiped freely), `mullu-staging` (droplet), later `mullu-prod`. The hyphen needs double quotes in SQL.
- Run `pnpm check` before finishing a change. Unit tests sit beside the code; `tests/integration` uses `mullu-test`; `tests/e2e` drives the built app (`docs/guides/testing.md`).
- Docs: `docs/` says what the system is, `docs/guides/` how to do something, `docs/reference/` holds material to look up. A change updates its docs, and a new file goes in the README's tables.
- Never commit real financial data, or copy real names, merchants, account names or amounts from an export into docs, tests or fixtures.
- User-facing text goes through i18n (English and Spanish), always both. Code returns error codes, not sentences. Names the user wrote are never translated.
- Every new or changed feature updates the in-app guide (`packages/i18n/src/guide.*.ts`, `apps/app/src/lib/guide.ts`) in the same change, when a person could wonder how it works. Fix a confusing screen first; the guide is not a patch for it.
- Setup happens where it is needed: a category or a recurring payment can be created without leaving the entry screen.
- When a change contradicts an ADR, write a new ADR rather than editing the accepted one.
