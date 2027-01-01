# Local setup

Needs Node 24 (`.nvmrc`), pnpm 12 and a PostgreSQL 18 container named `postgres18`.

## Once

```sh
pnpm install
pnpm db:setup                  # creates mullu-dev, mullu-test and mullu-e2e
cp .env.example .env           # then fill in BETTER_AUTH_SECRET
pnpm db:migrate
pnpm owner:create              # your sign-in, with a new budget
pnpm --filter @mullu/e2e-tests exec playwright install chromium
```

## Every day

```sh
pnpm dev                       # http://localhost:8081, after applying pending migrations
pnpm check                     # lint, format, types and every test
./scripts/check-image.sh       # builds the Docker image and checks that it starts
```

`design/prototype/index.html` is a clickable prototype that runs the real recurring logic. Edit `src.html` and rebuild it with `pnpm prototype`.

## Import from the Budget app

This creates a new budget. To add a year to one in use, see [Importing a past year](import-past-year.md).

```sh
pnpm import:budget data/Budget.xlsx            # dry run, saves nothing
pnpm import:budget data/Budget.xlsx --commit   # saves to mullu-dev and prints the budget's ID
pnpm owner:create --workspace <id>             # your sign-in for it
```

What each sheet becomes is in [the export's reference](../reference/budget-app-export.md).

## Start a database over

`pnpm db:reset <dev|test|e2e|all>` drops it, creates it again and migrates it. Resetting `dev` deletes your imported data and your sign-in, so it asks you to type its name first, or to pass `--yes`.
