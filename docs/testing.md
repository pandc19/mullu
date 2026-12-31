# Testing

| Command | What | Needs |
|---|---|---|
| `pnpm test` | Unit tests, next to the code as `*.test.ts` | Nothing |
| `pnpm test:integration` | `tests/integration`, against real PostgreSQL with row-level security on | `postgres18`, `pnpm db:setup` |
| `pnpm test:e2e` | Builds the app, then `tests/e2e`, Playwright in Chromium | `postgres18`, `pnpm db:setup`, the browser installed once |
| `pnpm check` | Lint, format, types and the three suites, in parallel | All of the above |

Install the browser with `pnpm --filter @mullu/e2e-tests exec playwright install chromium`.

The integration and browser tests empty their own databases when they start. To clear one by hand, use `pnpm db:reset test` or `pnpm db:reset e2e`.

## Unit

Money, ledger, recurrence and import rules. No database, no network, and dates are always passed in.

## Integration

- They run as `mullu_app`, the role the app uses, so row-level security applies.
- Each file rebuilds `mullu-test` from the migrations. The helper refuses any database whose name doesn't end in `-test` or `-e2e`, so `mullu-dev` is safe.
- Files run one at a time because they share that database.
- One test reads the catalog and fails if any table lacks forced row-level security. New tables are covered without editing it.

## End to end

They open the app as a phone would, and find things by the text or label a person uses.

- `app.spec.ts` drives the built app, served as in the Docker image, on `mullu-e2e`. That database is emptied at the start. Each test creates its own person, so tests run in parallel.
- `prototype.spec.ts` drives `design/prototype/` on a fixed date. Its recurring screens are not in the app yet; its tests go when they are.
- A click may take five seconds at most. Messages stay for seven, so one that covers a button fails the test.
- Any error in the browser's console fails the test, blocked scripts included.

## Fixtures

Invented data only. Shared ones are exported by their package as `@mullu/<package>/testing`.
