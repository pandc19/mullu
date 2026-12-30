# Testing

| Command | What | Needs |
|---|---|---|
| `pnpm test` | Unit tests, next to the code as `*.test.ts` | Nothing |
| `pnpm test:integration` | `tests/integration`, against real PostgreSQL with row-level security on | `postgres18`, `pnpm db:setup` |
| `pnpm test:e2e` | `tests/e2e`, Playwright in Chromium | The browser, installed once |
| `pnpm check` | Lint, format, types and the three suites, in parallel | All of the above |

Install the browser with `pnpm --filter @mullu/e2e-tests exec playwright install chromium`.

## Unit

Money, ledger, recurrence and import rules. No database, no network, and dates are always passed in.

## Integration

- They run as `mullu_app`, the role the app uses, so row-level security applies.
- Each file rebuilds `mullu-test` from the migrations. The helper refuses any database whose name doesn't end in `-test`, so `mullu-dev` is safe.
- Files run one at a time because they share that database.
- One test reads the catalog and fails if any table lacks forced row-level security. New tables are covered without editing it.

## End to end

They open the app as a phone would, and find things by the text or label a person uses. Until the app exists they run against `design/prototype/`, which uses the real `packages/core`, on a fixed date.

In Phase 1 they move to the built app with its own database, `mullu-e2e`, and cover sign-in too.

## Fixtures

Invented data only. Shared ones are exported by their package as `@mullu/<package>/testing`.
