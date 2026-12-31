# Mullu

A personal finance app: accounts, income and expenses, transfers, credit cards, recurring payments, budgets, and an AI analyst that explains where money goes and proposes what to cut.

**Status:** phase 1 has started. You can sign in, add income, expenses and transfers, and set up accounts and categories, in English and Spanish. Recurring payments exist in the ledger and the prototype, not yet in the app.

It starts as a single-user tool that replaces the iPhone app "Budget". It is designed so it can later be sold as a SaaS.

## Documentation

| Document | What it answers |
|---|---|
| [PRD](docs/PRD.md) | What we are building, for whom, and what is out of scope |
| [Roadmap](docs/roadmap.md) | In what order, and how we know each phase is done |
| [Architecture](docs/architecture.md) | Stack, components, security, AI design |
| [Data model](docs/data-model.md) | Ledger tables, rules, worked examples |
| [Deployment](docs/deployment.md) | How staging runs on the shared droplet |
| [Testing](docs/testing.md) | The three test suites and how to run them |
| [CI](docs/ci.md) | What runs on each pull request, and what we left out |
| [Brand](docs/brand.md) | Logo, colours, type and voice |
| [Import spec](docs/import-budget-app.md) | How a Budget app export maps to our model |
| [Budget app research](docs/research/budget-app.md) | What the current app does well and badly |
| [Decisions (ADRs)](docs/adr/README.md) | Why we chose what we chose |

## Name

Mullu is the Kichwa name of the *Spondylus* shell, valued and traded across the Andes long before coins. See [Brand](docs/brand.md).

## Development

Needs Node 24 (`.nvmrc`), pnpm 12 and a PostgreSQL 18 container named `postgres18`.

```sh
pnpm install
pnpm db:setup                  # creates mullu-dev, mullu-test and mullu-e2e
cp .env.example .env           # then fill in BETTER_AUTH_SECRET
pnpm db:migrate
pnpm --filter @mullu/e2e-tests exec playwright install chromium   # once
pnpm check                     # lint, format, types and every test
pnpm import:budget data/Budget.xlsx            # dry run, saves nothing
pnpm import:budget data/Budget.xlsx --commit   # saves to mullu-dev
```

To use the app:

```sh
pnpm owner:create                    # your sign-in, with a new budget
pnpm owner:create --workspace <id>   # or with one the importer filled; it prints the ID
pnpm dev                             # http://localhost:8081
./scripts/check-image.sh             # builds the Docker image and checks that it starts
```

`pnpm dev` applies pending migrations to `mullu-dev`.

**Settings → Download my data** gives an Excel file with the whole budget. To load it into another database that doesn't have that budget:

```sh
pnpm backup:restore mullu-2027-01-31.xlsx            # checks the file, saves nothing
pnpm backup:restore mullu-2027-01-31.xlsx --commit   # saves it and prints the balances
pnpm owner:create --workspace <id>                   # who signs in; the command above prints the ID
```

Set `DATABASE_URL` before the command to use a database other than `mullu-dev`. The hidden sheets are the ones read back, so changes made in Excel are ignored.

To start a local database over, `pnpm db:reset <dev|test|e2e|all>` drops it, creates it again and migrates it. Resetting `dev` deletes your imported data and your sign-in, so it asks you to type its name first, or to pass `--yes`.

`design/prototype/index.html` is a clickable prototype that runs the real recurring logic. Edit `src.html` and rebuild it with `pnpm prototype`.

## Conventions

- A decision that is expensive to reverse gets an ADR. Accepted ADRs are not rewritten; a new one supersedes them.
- Real financial data stays out of the repository. Put exports in `data/`, which git ignores. Tests use synthetic fixtures.
